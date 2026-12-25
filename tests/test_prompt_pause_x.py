import asyncio
import math
import queue
import sys
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import prompt_pause_x as gate


@pytest.fixture
def server(monkeypatch):
    events = queue.Queue()
    routes = {}
    def post(path):
        return lambda fn: routes.setdefault(path, fn)
    def send(event, payload, sid):
        assert event == gate.EVENT and sid == "test-browser"
        events.put(payload)
    def request(action, payload):
        async def body():
            return payload
        response = asyncio.run(routes[gate.ROUTE + "/" + action](SimpleNamespace(json=body)))
        return response["status"] if isinstance(response, dict) else response.status
    instance = SimpleNamespace(client_id="test-browser", send_sync=send,
                               routes=SimpleNamespace(post=post), request=request,
                               event=lambda: events.get(timeout=3))
    monkeypatch.setitem(sys.modules, "server", SimpleNamespace(PromptServer=SimpleNamespace(instance=instance)))
    gate.register_routes()
    yield instance
    assert not gate._pending


def test_repeat_and_reconnect(server):
    assert math.isnan(gate.PromptPauseX.IS_CHANGED(text="input"))
    assert gate.PromptPauseX.INPUT_TYPES()["required"]["text"][1]["forceInput"]
    previous = None
    with ThreadPoolExecutor() as pool:
        for edit in ["  edited\nsecond line  ", "", "input"]:
            future = pool.submit(gate._wait, server, lambda: None, 9, "test-graph", "input")
            start = server.event()
            token = start["token"]
            try:
                assert start["node"] == "9" and start["workflow"] == "test-graph"
                assert start["waiting"] and start["text"] == "input"
                assert token != previous and not future.done()
                assert server.request("recover", {"client_id": server.client_id}) == 200
                assert server.event() == {"active": [token]}
                assert server.event() == start
                assert server.request("resume", {"token": token, "text": None}) == 400
                assert server.request("resume", {"token": previous or "bad", "text": "wrong"}) == 409
                assert not future.done()
                assert server.request("resume", {"token": token, "text": edit}) == 200
                assert future.result(timeout=2) == (edit,)
                assert server.request("resume", {"token": token, "text": "duplicate"}) == 409
                assert not server.event()["waiting"]
                previous = token
            finally:
                gate._resume(token, "")


def test_interrupt_releases_worker(server):
    stopped = threading.Event()
    def check():
        if stopped.is_set():
            raise InterruptedError
    with ThreadPoolExecutor() as pool:
        future = pool.submit(gate._wait, server, check, 5, "test-graph", "input")
        token = server.event()["token"]
        stopped.set()
        with pytest.raises(InterruptedError):
            future.result(timeout=2)
        assert not server.event()["waiting"]
        assert not gate._resume(token, "late")


def test_no_browser_fails_instead_of_broadcasting(server):
    server.client_id = None
    with pytest.raises(RuntimeError, match="interactive"):
        gate._wait(server, lambda: None, 5, "test-graph", "input")
