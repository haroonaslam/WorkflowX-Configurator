"""Bundled and profile-local JSON libraries for PromptX Externals (Presets)."""

import asyncio
import base64
import json
import os
import tempfile
import threading
import uuid
from pathlib import Path

from aiohttp import web


_FOLDER = "workflowx/prompt_externals_presets"
_DEFAULTS = Path(__file__).resolve().parent / "presets" / "prompt_externals"
_ROUTE = "/workflowx/external-presets"
_LOCK = threading.Lock()


def _id(value):
    try:
        return str(uuid.UUID(str(value)))
    except ValueError as exc:
        raise ValueError("Invalid preset ID.") from exc


def _name(value, field):
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"Enter a {field}.")
    return value.strip()


def _entries(rows):
    if not isinstance(rows, list):
        raise ValueError("Expected a list of entries.")
    entries, seen = [], set()
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("Invalid entry.")
        ident = _id(row.get("id"))
        if ident in seen or not isinstance(row.get("text"), str):
            raise ValueError("Each entry needs a distinct ID and a text value.")
        seen.add(ident)
        thumb = row.get("thumbnail")
        if thumb is not None:
            header = "data:image/jpeg;base64,"
            if not isinstance(thumb, str) or not thumb.startswith(header):
                raise ValueError("Invalid thumbnail format.")
            image = base64.b64decode(thumb[len(header):], validate=True)
            if not image.startswith(b"\xff\xd8\xff") or not image.endswith(b"\xff\xd9"):
                raise ValueError("Invalid JPEG thumbnail.")
        entries.append(dict(id=ident, name=_name(row.get("name"), "name tag"),
                            text=row["text"], thumbnail=thumb))
    return entries


def _read(path):
    data = json.loads(path.read_text(encoding="utf-8"))
    if (not isinstance(data, dict) or data.get("version") != 1
            or data.get("id") != path.stem or not isinstance(data.get("revision"), int)):
        raise ValueError(f"Invalid preset file: {path.name}")
    return data


def _atomic_write(path, data):
    fd, temp = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(data)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temp, path)
    finally:
        Path(temp).unlink(missing_ok=True)


def _source(path):
    # A missing profile file with a recovery copy records a user deletion.
    if path.exists() or path.with_suffix(".json.bak").exists():
        return path
    return _DEFAULTS / path.name


def _backup(path, source):
    previous = source.read_bytes()
    backup = path.with_suffix(".json.bak")
    _atomic_write(backup, previous)
    if backup.read_bytes() != previous:
        raise OSError("Could not verify preset backup.")


def _delete(root, ident, revision):
    path = root / (_id(ident) + ".json")
    with _LOCK:
        source = _source(path)
        if _read(source)["revision"] != revision:
            raise web.HTTPConflict(text="This file changed. Reopen it before deleting.")
        root.mkdir(parents=True, exist_ok=True)
        _backup(path, source)
        path.unlink(missing_ok=True)
    return {"deleted": ident}


def _save(root, body):
    if not isinstance(body, dict):
        raise ValueError("Expected a preset file.")
    ident = _id(body.get("id"))
    revision = body.get("revision")
    if type(revision) is not int or revision < 0:
        raise ValueError("Invalid revision.")
    data = dict(version=1, id=ident, name=_name(body.get("name"), "file name"),
                category=_name(body.get("category"), "category"), revision=revision + 1,
                entries=_entries(body.get("entries")))
    path = root / (ident + ".json")
    with _LOCK:
        root.mkdir(parents=True, exist_ok=True)
        source = _source(path)
        exists = source.exists()
        if revision != (_read(source)["revision"] if exists else 0):
            raise web.HTTPConflict(text="This file changed in another editor. Reopen it before saving.")
        if path.exists():
            _backup(path, path)
        _atomic_write(path, json.dumps(data, indent=2, ensure_ascii=False).encode("utf-8"))
    return data


def _load(path):
    with _LOCK:
        return _read(_source(path))


def _list(root):
    files = []
    with _LOCK:
        names = {p.name for folder in (root, _DEFAULTS) for p in folder.glob("*.json")}
        for name in sorted(names):
            source = _source(root / name)
            if source.exists():
                data = _read(source)
                files.append({key: data[key] for key in ("id", "name", "category")})
    return files


def register_routes():
    from server import PromptServer

    server = getattr(PromptServer, "instance", None)
    if server is None:
        return

    def root(request):
        path = server.user_manager.get_request_user_filepath(request, _FOLDER, create_dir=False)
        if not path:
            raise web.HTTPForbidden(text="Profile unavailable.")
        return Path(path)

    @server.routes.get(_ROUTE)
    async def list_files(request):
        try:
            return web.json_response(await asyncio.to_thread(_list, root(request)))
        except ValueError as exc:
            raise web.HTTPBadRequest(text=str(exc)) from exc

    @server.routes.get(_ROUTE + "/{id}")
    async def read_file(request):
        try:
            path = root(request) / (_id(request.match_info["id"]) + ".json")
            return web.json_response(await asyncio.to_thread(_load, path))
        except FileNotFoundError as exc:
            raise web.HTTPNotFound(text="Preset file is unavailable.") from exc
        except ValueError as exc:
            raise web.HTTPBadRequest(text=str(exc)) from exc

    @server.routes.post(_ROUTE)
    async def save_file(request):
        try:
            data = await request.json()
            return web.json_response(await asyncio.to_thread(_save, root(request), data))
        except ValueError as exc:
            raise web.HTTPBadRequest(text=str(exc)) from exc

    @server.routes.delete(_ROUTE + "/{id}")
    async def delete_file(request):
        try:
            revision = int(request.query.get("revision", ""))
            result = await asyncio.to_thread(_delete, root(request), request.match_info["id"], revision)
            return web.json_response(result)
        except FileNotFoundError as exc:
            raise web.HTTPNotFound(text="Preset file is unavailable.") from exc
        except ValueError as exc:
            raise web.HTTPBadRequest(text=str(exc)) from exc
