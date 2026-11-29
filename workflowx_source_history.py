"""Bounded image histories owned by this ComfyUI process, never restored from disk."""
from collections import deque
from dataclasses import dataclass
import re
import threading
import time
import uuid

HISTORY_ROUTE = "/workflowx_configurator/run_controls"
LOADERS = {"LoadImage", "WorkflowX_LoadImageX", "WorkflowX_LoadImageXAdv"}
PRODUCERS = LOADERS | {"SaveImage", "PreviewImage"}


def history_key(value):
    values = tuple(str(value.get(name, "")) for name in ("workflow", "marker", "source", "source_type"))
    if any(not re.fullmatch(r"[A-Za-z0-9_.:-]{1,256}", part) for part in values[:3]) or values[3] not in PRODUCERS:
        raise ValueError("Choose an existing image source")
    return values


@dataclass(frozen=True)
class Capture:
    id: str
    png: bytes
    prompt_id: str


class SourceHistory:
    def __init__(self):
        self.session = uuid.uuid4().hex
        self.lock = threading.RLock()
        self.entries = {}
        self.selected = {}
        self.updated_at = {}

    def describe(self, key):
        with self.lock:
            entries = self.entries.get(key, ())
            ids = [entry.id for entry in entries]
            current = self.selected.get(key)
            return {"session": self.session, "captures": ids, "selected": current,
                    "index": ids.index(current) + 1 if current in ids else 0, "count": len(ids),
                    "updated_at": self.updated_at.get(key, 0)}

    def publish(self, key, png, prompt_id):
        with self.lock:
            entries = self.entries.setdefault(key, deque(maxlen=10))
            # Multiple destinations must not fill the history with the same run.
            if not any(entry.prompt_id == prompt_id for entry in entries):
                entry = Capture(uuid.uuid4().hex, bytes(png), prompt_id)
                entries.append(entry)
                self.selected[key] = entry.id
                self.updated_at[key] = time.time_ns()
            return self.describe(key)

    def capture(self, key, session, capture_id):
        with self.lock:
            if session != self.session:
                raise ValueError("ComfyUI restarted; this image history has been cleared")
            entry = next((entry for entry in self.entries.get(key, ()) if entry.id == capture_id), None)
            if entry is None:
                raise ValueError("This capture is no longer in the last ten images")
            return entry

    def select(self, key, capture_id):
        with self.lock:
            if not any(entry.id == capture_id for entry in self.entries.get(key, ())):
                raise ValueError("This capture is no longer in the last ten images")
            self.selected[key] = capture_id
            self.updated_at[key] = time.time_ns()
            return self.describe(key)


HISTORY = SourceHistory()


def copy_capture(key, session, capture_id, targets, write_image):
    """Each destination owns its copy, independent of deque eviction or mode."""
    if not isinstance(targets, list) or len(targets) > 100:
        raise ValueError("Invalid image targets")
    validated = []
    for target in targets:
        if not isinstance(target, dict) or target.get("target_type") not in LOADERS:
            raise ValueError("Unsupported image target")
        if any(not re.fullmatch(r"[A-Za-z0-9_.:-]{1,256}", str(target.get(field, ""))) for field in ("id", "target")):
            raise ValueError("Invalid image target identity")
        validated.append({field: target[field] for field in ("id", "target", "target_type")})
        marker = str(target.get("source_marker", key[1]))
        if not re.fullmatch(r"[A-Za-z0-9_.:-]{1,256}", marker):
            raise ValueError("Invalid source identity")
        validated[-1]["source_marker"] = marker
    capture = HISTORY.capture(key, session, capture_id)
    navigation_id = "history-" + uuid.uuid4().hex
    # Prepare every copy before committing the selection or publishing updates.
    prepared = [(target, write_image(capture.png)) for target in validated]
    state = HISTORY.select(key, capture_id)
    records = [dict(target, image=image, workflow=key[0],
                    source=key[2], source_type=key[3], session=HISTORY.session,
                    prompt_id=navigation_id, capture_id=capture.id,
                    completed_at=state["updated_at"]) for target, image in prepared]
    return {"history": state, "transfers": records}


def register_history_routes():
    import asyncio
    import json
    from aiohttp import web
    from server import PromptServer
    from .workflowx_run_controls import write_transfer_image

    server = getattr(PromptServer, "instance", None)
    routes = getattr(server, "routes", None)
    router = getattr(getattr(server, "app", None), "router", None)
    if (routes is None and router is None) or getattr(server, "_workflowx_source_history_routes", False):
        return

    async def session(request):
        return web.json_response({"session": HISTORY.session}, headers={"Cache-Control": "no-store"})

    async def describe(request):
        try:
            key = history_key(json.loads(request.query.get("key", "{}")))
            return web.json_response(HISTORY.describe(key), headers={"Cache-Control": "no-store"})
        except (ValueError, TypeError, AttributeError):
            return web.json_response({"error": "Invalid image source selection"}, status=400)

    async def image_status(request):
        try:
            payload = await request.json()
            images = payload.get("images") if isinstance(payload, dict) else None
            if not isinstance(images, list) or len(images) > 128 or any(
                not isinstance(image, str) or len(image) > 4096 for image in images
            ):
                raise ValueError("Invalid loader image list")
        except (ValueError, TypeError):
            return web.json_response({"error": "Invalid loader image list"}, status=400)
        return web.json_response({"valid": await asyncio.to_thread(check_loader_images, images)},
                                 headers={"Cache-Control": "no-store"})

    async def navigate(request):
        try:
            payload = await request.json()
            key = history_key(payload["key"])
            result = await asyncio.to_thread(copy_capture, key, payload["session"], payload["capture"],
                                             payload.get("targets", []), write_transfer_image)
            # The response updates the requesting tab; listeners update other tabs.
            for record in result["transfers"]:
                server.send_sync("workflowx_image_transfer", record)
            server.send_sync("workflowx_source_history", dict(zip(
                ("workflow", "marker", "source", "source_type"), key), history=result["history"]))
            return web.json_response(result)
        except (ValueError, TypeError, KeyError, AttributeError) as exc:
            return web.json_response({"error": str(exc)}, status=409)
        except OSError:
            return web.json_response({"error": "Could not copy this capture; target selections were kept"}, status=500)

    if routes is not None:
        # ComfyUI duplicates RouteTableDef entries under /api during startup.
        # Direct app.router registrations do not receive that alias.
        routes.get(HISTORY_ROUTE + "/session")(session)
        routes.get(HISTORY_ROUTE + "/history")(describe)
        routes.post(HISTORY_ROUTE + "/history")(navigate)
        routes.post(HISTORY_ROUTE + "/image-status")(image_status)
    else:
        router.add_get(HISTORY_ROUTE + "/session", session)
        router.add_get(HISTORY_ROUTE + "/history", describe)
        router.add_post(HISTORY_ROUTE + "/history", navigate)
        router.add_post(HISTORY_ROUTE + "/image-status", image_status)
    server._workflowx_source_history_routes = True


def check_loader_images(images):
    from PIL import Image
    from .load_image_x.runtime import resolve_annotated_image_path

    valid = []
    for image in images:
        try:
            _, path = resolve_annotated_image_path(image)
            if not path.is_file():
                continue
            with Image.open(path) as opened:
                opened.verify()
        except (OSError, ValueError, SyntaxError, Image.DecompressionBombError):
            continue
        valid.append(image)
    return valid
