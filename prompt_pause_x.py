"""Interactive, per-execution STRING gate for the ComfyUI prompt worker."""

import secrets
import threading
from dataclasses import dataclass, field


EVENT = "workflowx.prompt_pause"
ROUTE = "/workflowx_configurator/prompt_pause"


@dataclass
class _Pause:
    client: str
    node: str
    workflow: str
    text: str
    ready: threading.Event = field(default_factory=threading.Event)


_pending = {}
_lock = threading.Lock()


def _notify(server, token, pause, waiting):
    data = dict(token=token, node=pause.node, workflow=pause.workflow, waiting=waiting)
    if waiting:
        data["text"] = pause.text
    server.send_sync(EVENT, data, pause.client)


def _resume(token, text):
    with _lock:
        pause = _pending.get(token)
        if pause is None or pause.ready.is_set():
            return False
        pause.text = text
        pause.ready.set()
        return True


def _wait(server, check_interrupt, node, workflow, text):
    if not server.client_id:
        raise RuntimeError("Prompt PauseX requires an interactive ComfyUI browser. Bypass it for unattended runs.")
    pause = _Pause(server.client_id, str(node), workflow, text)
    token = secrets.token_urlsafe(32)
    with _lock:
        _pending[token] = pause
    try:
        _notify(server, token, pause, True)
        # Block the execution worker, leaving the web server free to accept edits.
        while not pause.ready.wait(0.15):
            check_interrupt()
        check_interrupt()
        return (pause.text,)
    finally:
        with _lock:
            del _pending[token]
        _notify(server, token, pause, False)


class PromptPauseX:
    CATEGORY = "WorkflowX/Prompting"
    DESCRIPTION = "Pause here to review or edit the incoming text. Resume passes the text to the next node for this run."
    RETURN_TYPES = ("STRING",)
    RETURN_NAMES = ("text",)
    FUNCTION = "pause"

    @classmethod
    def INPUT_TYPES(cls):
        return {
            "required": {"text": ("STRING", {"forceInput": True, "tooltip": "Connect the prompt to review."})},
            "hidden": {"unique_id": "UNIQUE_ID", "extra_pnginfo": "EXTRA_PNGINFO"},
        }

    @classmethod
    def IS_CHANGED(cls, **kwargs):
        return float("nan")

    def pause(self, text, unique_id, extra_pnginfo=None):
        from comfy.model_management import throw_exception_if_processing_interrupted
        from server import PromptServer

        workflow = (extra_pnginfo or {}).get("workflow") or {}
        return _wait(PromptServer.instance, throw_exception_if_processing_interrupted,
                     unique_id, str(workflow.get("id") or ""), text)


def register_routes():
    try:
        from aiohttp import web
        from server import PromptServer
    except ImportError:
        return
    server = getattr(PromptServer, "instance", None)
    if server is None or getattr(server, "_workflowx_prompt_pause", False):
        return
    server._workflowx_prompt_pause = True

    @server.routes.post(ROUTE + "/resume")
    async def resume(request):
        data = await request.json()
        if not isinstance(data, dict) or not all(isinstance(data.get(k), str) for k in ("token", "text")):
            return web.json_response({"error": "Missing pause token or text."}, status=400)
        if not _resume(data["token"], data["text"]):
            return web.json_response({"error": "This pause has ended."}, status=409)
        return web.json_response({"ok": True})

    @server.routes.post(ROUTE + "/recover")
    async def recover(request):
        data = await request.json()
        client = data.get("client_id") if isinstance(data, dict) else None
        if not isinstance(client, str) or not client:
            return web.json_response({"error": "Missing client."}, status=400)
        # Replay only to the socket that queued the job, never to the HTTP caller.
        with _lock:
            active = [token for token, pause in _pending.items() if pause.client == client and not pause.ready.is_set()]
            server.send_sync(EVENT, {"active": active}, client)
            for token in active:
                _notify(server, token, _pending[token], True)
        return web.json_response({"ok": True})
