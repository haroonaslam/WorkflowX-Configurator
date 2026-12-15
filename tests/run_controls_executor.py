"""CPU integration checks against the installed ComfyUI execution engine.

Run with the ComfyUI Python: python tests/run_controls_executor.py
All images live in a disposable directory; no server/profile is touched.
"""
import asyncio
import importlib
import json
from pathlib import Path
import sys
import tempfile
import types
import uuid

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT.parents[1]))
sys.argv = [sys.argv[0], "--cpu"]
import comfy.options
comfy.options.enable_args_parsing()
import execution
import folder_paths
import nodes
import torch
from PIL import Image

# Import our isolated modules without starting every custom-node package.
package = types.ModuleType("workflowx_control_fixture")
package.__path__ = [str(ROOT)]
sys.modules[package.__name__] = package
loaders = types.ModuleType(package.__name__ + ".load_image_x")
loaders.__path__ = [str(ROOT / "load_image_x")]
sys.modules[loaders.__name__] = loaders
controls = importlib.import_module(package.__name__ + ".workflowx_run_controls")
source_history = importlib.import_module(package.__name__ + ".workflowx_source_history")
runtime = importlib.import_module(loaders.__name__ + ".runtime")
advanced = importlib.import_module(loaders.__name__ + ".advanced")
nodes.NODE_CLASS_MAPPINGS.update(controls.NODE_CLASS_MAPPINGS)
nodes.NODE_CLASS_MAPPINGS.update(runtime.NODE_CLASS_MAPPINGS)
nodes.NODE_CLASS_MAPPINGS.update(advanced.NODE_CLASS_MAPPINGS)
controls.install_execution_hooks()

TRACE = []


class Source:
    RETURN_TYPES = ("IMAGE", "MASK")
    FUNCTION = "produce"

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"value": ("INT", {"default": 42})}}

    def produce(self, value):
        TRACE.append("source")
        return torch.full((2, 9, 13, 3), value / 255), torch.full((2, 9, 13), 0.25)


class Trace:
    RETURN_TYPES = ("IMAGE",)
    FUNCTION = "record"

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"image": ("IMAGE",), "label": ("STRING",)}}

    def record(self, image, label):
        if label == "fixture failure":
            raise RuntimeError(label)
        TRACE.append(label)
        return (image,)


class Output(Trace):
    OUTPUT_NODE = True


class AsyncOutput:
    RETURN_TYPES = ()
    FUNCTION = "wait"
    OUTPUT_NODE = True

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {}}

    async def wait(self):
        TRACE.append("async_started")
        try:
            await asyncio.sleep(2)
            TRACE.append("async_finished")
            return ()
        finally:
            TRACE.append("async_closed")


nodes.NODE_CLASS_MAPPINGS.update(FixtureSource=Source, FixtureTrace=Trace, FixtureOutput=Output, FixtureAsync=AsyncOutput)


class Server:
    client_id = "fixture"
    last_node_id = None

    def __init__(self):
        self.events = []

    def send_sync(self, event, data, *args):
        self.events.append((event, data))


def prompt(config=None, same=False, kind="LoadImage"):
    p = {"src": {"class_type": "FixtureSource", "inputs": {"value": 42}},
         "stop": {"class_type": "FixtureTrace", "inputs": {"image": ["src", 0], "label": "stop"}},
         "out": {"class_type": "FixtureOutput", "inputs": {"image": ["stop", 0], "label": "after"}}}
    if same:
        original = {"class_type": kind, "inputs": {"image": "original.png"}}
        if kind == "WorkflowX_LoadImageXAdv":
            original["inputs"]["workflowx_state"] = json.dumps({"load_mode": "from_node", "mode": "off"})
        p["target"] = {"class_type": controls.ADV_BRIDGE if kind.endswith("Adv") else controls.BRIDGE,
                       "inputs": {"transfer": "pair", "settings": json.dumps(original), "nonce": uuid.uuid4().hex}}
        p["targetout"] = {"class_type": "FixtureOutput", "inputs": {"image": ["target", 0], "label": "target_after"}}
    if config is not None:
        p["control"] = {"class_type": controls.CONTROL, "inputs": {"config": json.dumps(config)}}
    return p


def config(stop=True, same=False):
    return {"workflow": "disposable-fixture", "nonce": uuid.uuid4().hex,
            "stops": ["stop"] if stop else [], "transfers": [{
                "id": "pair", "source": "src", "source_type": "LoadImage", "target": "target",
                "target_type": "LoadImage", "same_run": same}]}


async def checks(directory):
    background_errors = []
    asyncio.get_running_loop().set_exception_handler(lambda _loop, context: background_errors.append(context))
    server = Server()
    executor = execution.PromptExecutor(server, cache_type=execution.CacheType.CLASSIC,
                                       cache_args={"ram": 1, "ram_inactive": 1, "lru": 0})

    async def run(p, expected_success=True, selected_outputs=None, extra_data=None):
        TRACE.clear(); server.events.clear()
        outputs = [id for id, n in p.items() if getattr(nodes.NODE_CLASS_MAPPINGS[n["class_type"]], "OUTPUT_NODE", False)]
        valid = await execution.validate_prompt("validate", p, selected_outputs if selected_outputs is not None else outputs)
        assert valid[0], valid
        result = await executor.execute_async(p, uuid.uuid4().hex, {"client_id": "fixture", **(extra_data or {})}, valid[2])
        state = result if hasattr(result, "history_result") else executor
        assert state.success is expected_success, state.status_messages
        return state.history_result["outputs"]

    # Both absent destination modes use exactly this prompt: no destination API
    # entry is required. The loader's original file stays byte-for-byte intact.
    for muted_mode in (2, 4):
        history = await run(prompt(config()))
        assert "after" not in TRACE, TRACE
        assert any(name == "workflowx_stopped" for name, _ in server.events)
        transfer = history["control"]["workflowx_transfers"][0]
        image = Image.open(directory / "temp" / transfer["image"]["subfolder"] / "image.png")
        assert image.size == (13, 9) and image.mode == "RGBA"
        assert image.getpixel((0, 0)) == (42, 42, 42, 191)
    print("PASS muted/bypassed destination, cached source, copy before stop, dimensions and alpha")

    # No controls: no scheduler changes leak into another queued workflow.
    await run(prompt())
    assert "after" in TRACE
    # Stop on a cached ancestor still prevents a cached output being staged.
    await run(prompt(config()))
    assert "after" not in TRACE and any(name == "workflowx_stopped" for name, _ in server.events)
    print("PASS independent normal queue and cached StopX")

    watched = config()
    metadata = {controls.CAPTURE_METADATA: {"workflow": watched["workflow"],
        "captures": [{"marker": "capture_marker", "source": "src", "source_type": "LoadImage"}]}}
    watched["transfers"][0]["source_marker"] = "capture_marker"
    await run(prompt(watched), extra_data=metadata)
    states = [data for event, data in server.events if event == "workflowx_source_history"]
    assert states and states[0]["history"]["count"] == 1
    copied = next(data for event, data in server.events if event == "workflowx_image_transfer")
    assert copied["completed_at"] == states[0]["history"]["updated_at"]
    key = ("disposable-fixture", "capture_marker", "src", "LoadImage")
    first_capture = controls.HISTORY.describe(key)["selected"]
    p = prompt()
    p["src"]["inputs"]["value"] = 99
    history = await run(p, selected_outputs=["out"], extra_data=metadata)
    state = controls.HISTORY.describe(key)
    assert state["count"] == 2 and first_capture in state["captures"]
    assert not any(name == "workflowx_image_transfer" for name, _ in server.events)
    assert "control" not in history
    print("PASS SourceX history captures before StopX and without a private output")

    p["src"]["inputs"]["value"] = 100
    publish = controls.HISTORY.publish
    def unavailable(*args):
        raise OSError("fixture history is unavailable")
    controls.HISTORY.publish = unavailable
    try:
        await run(p, selected_outputs=["out"], extra_data=metadata)
        assert "after" in TRACE
        p = prompt(watched)
        history = await run(p, extra_data=metadata)
        assert history["control"]["workflowx_transfers"]
        assert history["control"]["workflowx_stopped"] == "stop"
        assert "after" not in TRACE
    finally:
        controls.HISTORY.publish = publish
    assert controls.HISTORY.describe(key) == state

    invalid = prompt()
    invalid["bad"] = {"class_type": "LoadImage", "inputs": {"image": "missing-fixture.png"}}
    invalid["out"]["inputs"]["image"] = ["bad", 0]
    valid = await execution.validate_prompt("invalid-output", invalid, ["out"])
    assert not valid[0] and not valid[2], valid
    print("PASS history failures do not affect execution, transfer or StopX; invalid selected output is rejected")

    uncached = execution.PromptExecutor(server, cache_type=execution.CacheType.NONE,
                                       cache_args={"ram": 1, "ram_inactive": 1, "lru": 0})
    isolated_id = uuid.uuid4().hex
    result = await uncached.execute_async(prompt(), isolated_id, {"client_id": "fixture", **metadata}, ["out"])
    assert (result if hasattr(result, "history_result") else uncached).success and controls.HISTORY.describe(key)["count"] == 3
    print("PASS passive history captures with ComfyUI's cache disabled")

    last_metadata = {controls.CAPTURE_METADATA: dict(metadata[controls.CAPTURE_METADATA], last_outputs=[{
        "id": "pair", "source_marker": "capture_marker", "source": "src", "source_type": "LoadImage",
        "target": "target", "target_type": "LoadImage", "mode": "last_output"}])}
    p = prompt()
    p["src"]["inputs"]["value"] = 101
    history = await run(p, selected_outputs=["out"], extra_data=last_metadata)
    last_image = history["workflowx_last_output"]["workflowx_transfers"][0]["image"]
    events = [name for name, _ in server.events]
    assert events.index("execution_success") < events.index("workflowx_image_transfer")
    refiner = {"target": {"class_type": "LoadImage", "inputs": {
        "image": f'{last_image["subfolder"]}/{last_image["name"]} [temp]'}},
        "refiner": {"class_type": "FixtureOutput", "inputs": {"image": ["target", 0], "label": "refiner"}}}
    for i in range(2):
        refiner["refiner"]["inputs"]["label"] = f"refiner-{i}"
        output = await run(refiner, selected_outputs=["refiner"], extra_data=last_metadata)
        assert TRACE == [f"refiner-{i}"] and "workflowx_last_output" not in output

    p = prompt({"workflow": watched["workflow"], "stops": ["stop"], "transfers": []})
    p["src"]["inputs"]["value"] = 102
    history = await run(p, extra_data=last_metadata)
    assert history["control"]["workflowx_stopped"] == "stop"
    assert history["control"]["workflowx_transfers"][0]["mode"] == "last_output"
    p = prompt()
    p["src"]["inputs"]["value"] = 103
    p["out"]["inputs"]["label"] = "fixture failure"
    history = await run(p, expected_success=False, extra_data=last_metadata)
    assert "workflowx_last_output" not in history
    assert not any(name == "workflowx_image_transfer" for name, _ in server.events)
    print("PASS Last output delivers on success and at StopX; repeated refiners never run Stage 1")

    bootstrap = config(stop=False, same=True)
    bootstrap["transfers"][0].update(source="producer", source_type="PreviewImage")
    p = prompt(bootstrap, same=True)
    p["producer"] = {"class_type": "PreviewImage", "inputs": {"images": ["src", 0]}}
    p["target"]["inputs"]["source_node"] = "producer"
    history = await run(p, selected_outputs=["targetout"])
    assert TRACE == ["source", "target_after"] or TRACE == ["target_after"], TRACE
    assert history["control"]["workflowx_transfers"][0]["source"] == "producer"
    p["producer"]["inputs"]["images"] = ["bad", 0]
    p["bad"] = {"class_type": "LoadImage", "inputs": {"image": "missing-fixture.png"}}
    invalid_relay = await execution.validate_prompt("invalid-relay", p, ["targetout"])
    assert not invalid_relay[0] and not invalid_relay[2] and "bad" in invalid_relay[3]
    print("PASS selective relay bootstraps via PreviewImage and rejects an invalid producer during validation")

    for kind in ("LoadImage", "WorkflowX_LoadImageX", "WorkflowX_LoadImageXAdv"):
        await run(prompt(config(stop=False, same=True), same=True, kind=kind))
        cache = await executor.caches.outputs.get("target")
        result = cache.outputs[0][0]
        assert result.shape == (1, 9, 13, 3), (kind, result.shape)
        assert abs(float(result[0, 0, 0, 0]) - 42 / 255) < 1e-6
    print("PASS same-run transfer through native/basic/advanced loaders")

    for kind in ("LoadImage", "WorkflowX_LoadImageX", "WorkflowX_LoadImageXAdv"):
        conf = config(stop=False)
        conf["transfers"][0]["source"] = "loader_source"
        conf["transfers"][0]["source_type"] = kind
        p = prompt(conf)
        p["loader_source"] = {"class_type": kind, "inputs": {"image": "original.png"}}
        if kind.endswith("Adv"):
            p["loader_source"]["inputs"]["workflowx_state"] = json.dumps({"mode": "off"})
        history = await run(p)
        result = history["control"]["workflowx_transfers"][0]["image"]
        image = Image.open(directory / "temp" / result["subfolder"] / "image.png")
        assert image.size == (2, 2) and image.convert("RGB").getpixel((0, 0)) == (255, 0, 0)
    print("PASS native/basic/advanced loaders as disconnected sources")

    conf = config()
    conf["transfers"][0].update(source="preview", source_type="PreviewImage")
    p = prompt(conf)
    p["preview"] = {"class_type": "PreviewImage", "inputs": {"images": ["src", 0]}}
    history = await run(p)
    result = history["control"]["workflowx_transfers"][0]["image"]
    assert Image.open(directory / "temp" / result["subfolder"] / "image.png").size == (13, 9)
    assert "after" not in TRACE
    print("PASS real PreviewImage capture before StopX")

    # Only the first preview can run. The second loader has a validation-only
    # bridge without a source, transfer, or file, including on cached requeues.
    for kind in ("LoadImage", "WorkflowX_LoadImageX", "WorkflowX_LoadImageXAdv"):
        conf = config(same=True)
        conf["stops"] = ["first"]
        conf["transfers"][0].update(source="first", source_type="PreviewImage")
        p = prompt(conf, same=True)
        p["first"] = {"class_type": "PreviewImage", "inputs": {"images": ["src", 0]}}
        p["target"]["inputs"]["source_node"] = "first"
        p["second"] = {"class_type": "PreviewImage", "inputs": {"images": ["target", 0]}}
        p["pending"] = {"class_type": controls.ADV_BRIDGE if kind.endswith("Adv") else controls.BRIDGE,
                        "inputs": {"transfer": "waiting", "nonce": uuid.uuid4().hex,
                                   "settings": json.dumps({"class_type": kind, "inputs": {"image": "expired.png [temp]"}})}}
        p["save"] = {"class_type": "SaveImage", "inputs": {"images": ["pending", 0], "filename_prefix": "forbidden"}}
        metadata = {"workflow": conf["workflow"], "captures": [
            {"marker": "stage2", "source": "second", "source_type": "PreviewImage"}],
            "last_outputs": [{"id": "waiting", "source_marker": "stage2", "source": "second",
                              "source_type": "PreviewImage", "target": "pending", "target_type": kind}]}
        for _ in range(2):
            history = await run(p, selected_outputs=["first", "second", "save"],
                                extra_data={controls.CAPTURE_METADATA: metadata})
            assert history["control"]["workflowx_stopped"] == "first"
            assert [r["id"] for r in history["control"]["workflowx_transfers"]] == ["pair"]
            assert not {"second", "save", "pending"}.intersection(history)
            assert not any(name == "workflowx_source_history" for name, _ in server.events)
            assert not list((directory / "output").glob("forbidden*"))
    print("PASS cold and cached StopX runs never process, publish or save a placeholder")

    p = prompt(config())
    p["async"] = {"class_type": "FixtureAsync", "inputs": {}}
    await run(p)
    assert "async_started" not in TRACE, TRACE
    print("PASS StopX keeps independent async work from starting")

    # A stage boundary bridged only by Image TargetX has no prompt link from
    # StopX to the refiner. Its preloaded input must not make it run first.
    for kind in ("LoadImage", "WorkflowX_LoadImageX", "WorkflowX_LoadImageXAdv"):
        conf = config()
        conf["transfers"][0]["target_type"] = kind
        p = prompt(conf)
        p["target"] = {"class_type": kind, "inputs": {"image": "original.png"}}
        if kind.endswith("Adv"):
            p["target"]["inputs"]["workflowx_state"] = json.dumps({"mode": "off"})
        p["refiner"] = {"class_type": "FixtureOutput", "inputs": {"image": ["target", 0], "label": "refiner"}}
        # A prompt edit invalidates the first stage while the refiner already has an image.
        p["src"]["inputs"]["value"] += 1
        history = await run(p)
        assert "refiner" not in TRACE, TRACE
        assert history["control"]["workflowx_stopped"] == "stop"
        assert history["control"]["workflowx_transfers"][0]["target"] == "target"
        assert p["target"]["inputs"]["image"] == "original.png"
        del p["control"]  # Segment RunX omits stops and automatic transfers.
        await run(p, selected_outputs=["refiner"])
        assert TRACE == ["refiner"], TRACE
    print("PASS edited normal queues stop before a disconnected refiner; selective refiner queues still run")

    # SaveImage/PreviewImage cache UI descriptors use the first produced file.
    Image.new("RGBA", (7, 5), (10, 20, 30, 80)).save(directory / "temp" / "saved.png")
    cache = types.SimpleNamespace(ui={"output": {"images": [{"filename": "saved.png", "subfolder": "", "type": "temp"}]}}, outputs=[])
    saved = controls.copy_first_image(cache, "PreviewImage")
    assert Image.open(directory / "temp" / saved["subfolder"] / "image.png").getpixel((0, 0)) == (10, 20, 30, 80)
    print("PASS save/preview image source")

    broken = config(stop=False)
    broken["transfers"][0]["source"] = "stop"
    # Use a node that produced no IMAGE data to verify the failure path.
    p = prompt(broken)
    p["stop"] = {"class_type": "FixtureOutput", "inputs": {"image": ["src", 0], "label": "stop"}}
    original = controls.copy_first_image
    def fail(*args):
        raise OSError("fixture copy failure")
    controls.copy_first_image = fail
    try:
        await run(p, expected_success=False)
        assert not any(name == "workflowx_image_transfer" for name, _ in server.events)
    finally:
        controls.copy_first_image = original
    print("PASS failed copies publish no loader update")
    await asyncio.sleep(0)
    assert not background_errors, background_errors


with tempfile.TemporaryDirectory(prefix="workflowx-run-controls-") as temporary:
    directory = Path(temporary)
    for name in ("input", "output", "temp"):
        (directory / name).mkdir()
    folder_paths.set_input_directory(str(directory / "input"))
    folder_paths.set_output_directory(str(directory / "output"))
    folder_paths.set_temp_directory(str(directory / "temp"))
    Image.new("RGB", (2, 2), "red").save(directory / "input" / "original.png")
    Image.new("RGB", (2, 2)).save(directory / "temp" / "transfer", format="PNG")
    (directory / "input" / "broken.png").write_bytes(b"not an image")
    assert source_history.check_loader_images(["original.png", "transfer [temp]", "deleted.png [temp]", "broken.png", "../outside.png"]) == [
        "original.png", "transfer [temp]"]
    print("PASS file check accepts valid annotated images and rejects expired or corrupt inputs")
    before = (directory / "input" / "original.png").read_bytes()
    asyncio.run(checks(directory))
    assert (directory / "input" / "original.png").read_bytes() == before
