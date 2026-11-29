import importlib.util
import io
import pathlib
import sys
import types

import pytest
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("workflowx_history_test", ROOT / "workflowx_source_history.py")
history = importlib.util.module_from_spec(spec)
sys.modules[spec.name] = history
spec.loader.exec_module(history)
KEY = ("fixture-workflow", "wrapper:source", "wrapper:producer", "LoadImage")


def png(color=0):
    output = io.BytesIO()
    Image.new("RGBA", (3, 2), (color, 20, 30, 100)).save(output, format="PNG")
    return output.getvalue()


def test_bounded_history_isolated_by_workflow_marker_and_producer():
    store = history.SourceHistory()
    first = store.publish(KEY, png(), "job-0")["selected"]
    for i in range(1, 12):
        store.publish(KEY, png(i), f"job-{i}")
    state = store.describe(KEY)
    assert state["count"] == state["index"] == 10
    assert first not in state["captures"]
    selected = store.capture(KEY, store.session, state["selected"])
    assert Image.open(io.BytesIO(selected.png)).getpixel((0, 0)) == (11, 20, 30, 100)
    for key in [("other", *KEY[1:]), (KEY[0], "other", *KEY[2:]), (*KEY[:2], "other", KEY[3])]:
        assert store.describe(key)["count"] == 0
    store.publish(KEY, png(99), "job-11")
    assert store.describe(KEY) == state  # Multiple destinations count once.


def test_new_server_has_no_history_and_rejects_previous_session():
    original = history.SourceHistory()
    state = original.publish(KEY, png(), "job")
    restarted = history.SourceHistory()
    assert restarted.session != original.session
    assert restarted.describe(KEY)["count"] == 0
    with pytest.raises(ValueError, match="restarted"):
        restarted.capture(KEY, state["session"], state["selected"])


def test_navigation_copies_have_independent_lifetime_and_failure_keeps_cursor(tmp_path, monkeypatch):
    store = history.SourceHistory()
    monkeypatch.setattr(history, "HISTORY", store)
    first = store.publish(KEY, png(1), "one")["selected"]
    latest = store.publish(KEY, png(2), "two")["selected"]
    targets = [{"id": "pair", "target": "loader", "target_type": "LoadImage"}]
    def write(data):
        (tmp_path / "selected.png").write_bytes(data)
        return {"name": "selected.png", "subfolder": "fixture", "type": "temp"}
    result = history.copy_capture(KEY, store.session, first, targets, write)
    assert result["history"]["index"] == 1
    assert result["transfers"][0]["session"] == store.session
    assert result["transfers"][0]["target"] == "loader"
    store.select(KEY, latest)
    def fail(_data):
        raise OSError("fixture")
    with pytest.raises(OSError):
        history.copy_capture(KEY, store.session, first, targets, fail)
    assert store.describe(KEY)["selected"] == latest
    for i in range(10):
        store.publish(KEY, png(i + 3), f"later-{i}")
    with pytest.raises(ValueError, match="last ten"):
        store.capture(KEY, store.session, first)
    assert Image.open(tmp_path / "selected.png").getpixel((0, 0)) == (1, 20, 30, 100)


def test_routes_clear_on_restart_and_preserve_copy_contract(tmp_path, monkeypatch):
    import asyncio
    import json
    from aiohttp import web
    from aiohttp.test_utils import TestClient, TestServer
    store = history.SourceHistory()
    monkeypatch.setattr(history, "HISTORY", store)
    state = store.publish(KEY, png(1), "one")
    monkeypatch.setattr(history, "check_loader_images", lambda images: [image for image in images if image == "valid.png"])
    application = web.Application()
    events = []
    server = types.SimpleNamespace(app=application, routes=web.RouteTableDef(), send_sync=lambda *args: events.append(args))
    monkeypatch.setitem(sys.modules, "server", types.SimpleNamespace(PromptServer=types.SimpleNamespace(instance=server)))
    helpers = types.ModuleType("history_route_fixture.workflowx_run_controls")
    def write(data):
        (tmp_path / "copy.png").write_bytes(data)
        return {"name": "copy.png", "subfolder": "fixture", "type": "temp"}
    helpers.write_transfer_image = write
    monkeypatch.setitem(sys.modules, helpers.__name__, helpers)
    monkeypatch.setattr(history, "__package__", "history_route_fixture")
    history.register_history_routes()
    history.register_history_routes()  # Idempotent registration.
    # Match PromptServer.add_routes(), including the frontend's /api alias.
    api_routes = web.RouteTableDef()
    for route in server.routes:
        api_routes.route(route.method, "/api" + route.path)(route.handler, **route.kwargs)
    application.add_routes(api_routes)
    application.add_routes(server.routes)
    async def check():
        async with TestClient(TestServer(application)) as client:
            key = dict(zip(("workflow", "marker", "source", "source_type"), KEY))
            response = await client.get(history.HISTORY_ROUTE + "/history", params={"key": json.dumps(key)})
            assert (await response.json())["count"] == 1
            response = await client.post(history.HISTORY_ROUTE + "/history", json={"key": key, "session": store.session,
                "capture": state["selected"], "targets": [{"id": "pair", "target": "loader", "target_type": "WorkflowX_LoadImageXAdv"}]})
            assert response.status == 200
            assert (await response.json())["transfers"][0]["image"]["name"] == "copy.png"
            assert events[0][0] == "workflowx_image_transfer"
            store.publish(KEY, png(2), "two")
            for prefix in ("/api", ""):
                response = await client.post(prefix + history.HISTORY_ROUTE + "/image-status", json={"images": ["valid.png", "missing.png"]})
                assert response.status == 200
                assert (await response.json())["valid"] == ["valid.png"]
                response = await client.get(prefix + history.HISTORY_ROUTE + "/session")
                assert (await response.json())["session"] == store.session
                for capture_id in (state["selected"], store.describe(KEY)["captures"][-1]):
                    response = await client.post(prefix + history.HISTORY_ROUTE + "/history", json={"key": key,
                        "session": store.session, "capture": capture_id,
                        "targets": [{"id": "pair", "target": "loader", "target_type": "LoadImage"}]})
                    assert response.status == 200
                    assert (await response.json())["history"]["selected"] == capture_id
            history.HISTORY = history.SourceHistory()
            response = await client.get(history.HISTORY_ROUTE + "/history", params={"key": json.dumps(key)})
            assert (await response.json())["count"] == 0
            response = await client.post(history.HISTORY_ROUTE + "/history", json={"key": key,
                "session": store.session, "capture": state["selected"], "targets": []})
            assert response.status == 409
    asyncio.run(check())
