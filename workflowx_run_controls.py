"""Per-prompt execution boundaries and image mailboxes for free-floating controls.

The canvas is never mutated by execution. Scheduler hooks are inert unless the
submitted prompt contains our private control node, and state is task-local.
"""
from __future__ import annotations

import asyncio
from contextvars import ContextVar
from functools import wraps
import json
import io
import logging
from pathlib import Path
import time
import uuid
from .workflowx_source_history import HISTORY, LOADERS, history_key

CONTROL = "WorkflowX_RunControls"
BRIDGE = "WorkflowX_ImageTransferLoader"
ADV_BRIDGE = "WorkflowX_ImageTransferLoaderAdv"
CAPTURE_METADATA = "workflowx_source_history"
_job = ContextVar("workflowx_run_controls", default=None)
logger = logging.getLogger(__name__)


class RunControls:
    CATEGORY = "WorkflowX/Internal"
    DEV_ONLY = True
    RETURN_TYPES = ()
    FUNCTION = "finish"
    OUTPUT_NODE = True

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"config": ("STRING", {"default": "{}"})}}

    @classmethod
    def IS_CHANGED(cls, **kwargs):
        return float("nan")

    def finish(self, config):
        return ()


class ImageTransferLoader:
    CATEGORY = "WorkflowX/Internal"
    DEV_ONLY = True
    RETURN_TYPES = ("IMAGE", "MASK")
    FUNCTION = "load"

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {name: ("STRING",) for name in ("transfer", "settings", "nonce")},
                "optional": {"source_node": ("STRING",)}}

    def load(self, transfer, settings, nonce, source_node=None):
        import nodes
        job = _job.get()
        if job is None or transfer not in job["copies"]:
            raise ValueError("Image TargetX has not received its source image")
        options = json.loads(settings)
        payload = job["copies"][transfer]
        image = f'{payload["subfolder"]}/{payload["name"]} [temp]'
        cls = nodes.NODE_CLASS_MAPPINGS[options["class_type"]]
        inputs = dict(options["inputs"], image=image)
        if options["class_type"] == "WorkflowX_LoadImageXAdv":
            state = json.loads(inputs.get("workflowx_state") or "{}")
            state["load_mode"] = "direct"
            inputs["workflowx_state"] = json.dumps(state)
        return getattr(cls(), cls.FUNCTION)(**inputs)


class ImageTransferLoaderAdv(ImageTransferLoader):
    RETURN_TYPES = ("IMAGE", "MASK", "MASK", "INT", "INT")


def encode_first_image(cache, source_kind):
    import numpy as np
    from PIL import Image
    from .load_image_x.runtime import resolve_annotated_image_path

    if cache is None:
        raise ValueError("Image SourceX produced no image")
    images = (cache.ui or {}).get("output", {}).get("images", [])
    if images:
        item = images[0]
        path = "/".join(filter(None, [item.get("subfolder"), item["filename"]]))
        _, source = resolve_annotated_image_path(f'{path} [{item.get("type", "output")}]')
        with Image.open(source) as opened:
            opened.seek(0)
            image = opened.copy()
    else:
        # Comfy's cache outputs are lists (one entry per mapped invocation).
        tensor = cache.outputs[0][0][0].detach().cpu().float().clamp(0, 1)
        array = (tensor.numpy() * 255).round().astype(np.uint8)
        if array.shape[-1] == 1:
            array = array[..., 0]
        image = Image.fromarray(array)
        if len(cache.outputs) > 1 and cache.outputs[1]:
            mask = cache.outputs[1][0][0].detach().cpu().float().clamp(0, 1)
            if tuple(mask.shape) == tuple(tensor.shape[:2]) and image.mode != "RGBA":
                image = image.convert("RGBA")
                image.putalpha(Image.fromarray(((1 - mask.numpy()) * 255).round().astype(np.uint8)))
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def write_transfer_image(png):
    """Write a new, owned PNG slot; never overwrite a loader's existing file."""
    import folder_paths
    directory = Path(folder_paths.get_temp_directory()) / "workflowx_transfers" / uuid.uuid4().hex
    directory.mkdir(parents=True)
    (directory / "image.png").write_bytes(png)
    return {"name": "image.png", "subfolder": f"workflowx_transfers/{directory.name}", "type": "temp"}


def copy_first_image(cache, source_kind):
    return write_transfer_image(encode_first_image(cache, source_kind))


def _error(node_id, exc):
    return {"node_id": node_id, "exception_message": f"WorkflowX: {exc}",
            "exception_type": "WorkflowX.RunControlError", "traceback": [], "current_inputs": {}}


async def publish_last_outputs(server, client_id, history, job, prompt_id):
    records = []
    for transfer, png, captured_at in job["pending_last_outputs"]:
        try:
            image = await asyncio.to_thread(write_transfer_image, png)
        except Exception:
            logger.warning("Image TargetX could not copy the last output", exc_info=True)
            continue
        capture = job["capture_states"].get(transfer["source_marker"], {})
        records.append(dict(transfer, image=image, workflow=job["observer_workflow"], prompt_id=prompt_id,
                            capture_id=capture.get("selected"), completed_at=captured_at, session=HISTORY.session))
    if not records:
        return
    outputs = history["outputs"]
    key = job["control"]
    if key is None:
        key = "workflowx_last_output"
        while key in outputs:
            key += "_"
        history["meta"][key] = {}
    outputs.setdefault(key, {}).setdefault("workflowx_transfers", []).extend(records)
    for record in records:
        server.send_sync("workflowx_image_transfer", record, client_id)


def install_execution_hooks():
    import execution
    from comfy_execution.graph import ExecutionList
    from comfy_execution.graph_utils import is_link

    if getattr(execution.execute, "_workflowx_run_controls", False):
        return
    original_prompt = execution.PromptExecutor.execute_async
    original_stage = ExecutionList.stage_node_execution
    original_cache_update = ExecutionList.cache_update
    original_execute = execution.execute
    original_validate_inputs = execution.validate_inputs

    def order(execution_list, source, target):
        # A cached source still has a copy to perform. ComfyUI's native strong
        # link skips cached nodes, so add an ordering edge for the scheduled copy.
        execution_list.add_strong_link(source, None, target)
        if source in execution_list.pendingNodes and target not in execution_list.blocking[source]:
            execution_list.blocking[source][target] = {None: True}
            execution_list.blockCount[target] += 1

    @wraps(original_validate_inputs)
    async def validate_inputs(prompt_id, prompt, item, validated, visiting=None):
        node = prompt.get(item, {})
        source = node.get("inputs", {}).get("source_node")
        if (node.get("class_type") in (BRIDGE, ADV_BRIDGE) and source is not None
                and item not in validated and item not in (visiting or ())):
            # Save Image and Preview Image have no output socket to validate via
            # a native link. Treat the relay source as an input for validation.
            if not isinstance(source, str) or source not in prompt:
                errors = [{"type": "required_input_missing", "message": "Image TargetX source unavailable",
                           "details": "Choose a source available for this run.", "extra_info": {}}]
                validated[item] = (False, errors, item)
                return validated[item]
            valid, _, _ = await execution.validate_inputs(prompt_id, prompt, source, validated, [*(visiting or ()), item])
            if not valid:
                validated[item] = (False, [], item)
                return validated[item]
        return await original_validate_inputs(prompt_id, prompt, item, validated, visiting)

    @wraps(original_prompt)
    async def execute_prompt(self, prompt, prompt_id, extra_data=None, execute_outputs=None):
        controls = [(key, value) for key, value in prompt.items() if value["class_type"] == CONTROL]
        job = None
        config = {}
        key = None
        if controls:
            if len(controls) != 1:
                raise ValueError("A prompt can contain only one WorkflowX control record")
            key, control = controls[0]
            config = json.loads(control["inputs"]["config"])
        metadata = (extra_data or {}).get(CAPTURE_METADATA, config)
        observers = {}
        last_outputs = {}
        if isinstance(metadata, dict) and isinstance(metadata.get("captures"), list):
            for capture in metadata["captures"]:
                if not isinstance(capture, dict):
                    continue
                try:
                    identity = history_key(dict(capture, workflow=metadata.get("workflow")))
                except (ValueError, TypeError):
                    continue
                if identity[2] in prompt:
                    observers.setdefault(identity[2], set()).add(identity)
        if isinstance(metadata, dict) and isinstance(metadata.get("last_outputs"), list):
            for transfer in metadata["last_outputs"]:
                if not isinstance(transfer, dict) or transfer.get("target_type") not in LOADERS:
                    continue
                source = transfer.get("source")
                if not isinstance(source, str) or source not in observers:
                    continue
                marker = transfer.get("source_marker")
                if any(key[1] == marker and key[3] == transfer.get("source_type") for key in observers[source]):
                    last_outputs.setdefault(source, []).append(transfer)
        if key is not None or observers:
            job = dict(config, control=key, copies={}, initialized=False, stopped=None,
                       observers=observers, observed_outputs={}, capture_states={}, last_outputs=last_outputs,
                       observer_workflow=metadata.get("workflow") if isinstance(metadata, dict) else None,
                       pending_last_outputs=[])
        token = _job.set(job)
        try:
            result = await original_prompt(self, prompt, prompt_id, extra_data or {}, execute_outputs or [])
            # Concurrent ComfyUI returns a PromptRun. Older versions keep
            # completion state on the executor and return None.
            run = result if hasattr(result, "history_result") else self
            if job and job["pending_last_outputs"] and run.success:
                await publish_last_outputs(self.server, (extra_data or {}).get("client_id"),
                                           run.history_result, job, prompt_id)
            return result
        finally:
            _job.reset(token)

    @wraps(original_cache_update)
    def cache_update(execution_list, node_id, value):
        result = original_cache_update(execution_list, node_id, value)
        job = _job.get()
        if job and node_id in job["observers"]:
            job["observed_outputs"][node_id] = value
        return result

    @wraps(original_stage)
    async def stage(self):
        job = _job.get()
        if job and job["control"] is not None and not job["initialized"]:
            job["initialized"] = True
            try:
                # Schedule sources even when their destinations have no API node
                # (muted/bypassed), or their results are already cached.
                transfers = [transfer for transfer in job.get("transfers", []) if
                             not transfer.get("same_run") or transfer["target"] in self.pendingNodes]
                for transfer in transfers:
                    source = transfer["source"]
                    self.add_node(source)
                stops = job.get("stops", [])
                for stop in stops:
                    self.add_node(stop)
                for transfer in transfers:
                    source = transfer["source"]
                    if job["control"] in self.pendingNodes:
                        order(self, source, job["control"])
                    else:
                        self.cache_link(source, job["control"])
                    if transfer.get("same_run") and transfer["target"] in self.pendingNodes:
                        order(self, source, transfer["target"])
                for stop in stops:
                    for transfer in transfers:
                        if transfer["source"] != stop:
                            order(self, transfer["source"], stop)
                    # A cached downstream output otherwise skips its cached
                    # ancestors completely, including the selected stop point.
                    def depends(node, ancestor, seen):
                        if node in seen:
                            return False
                        seen.add(node)
                        for value in self.dynprompt.get_node(node)["inputs"].values():
                            if is_link(value):
                                parent = str(value[0])
                                if parent == ancestor or depends(parent, ancestor, seen):
                                    return True
                        return False
                    for pending in list(self.pendingNodes):
                        if pending != stop and depends(pending, stop, set()):
                            order(self, stop, pending)

                if stops:
                    # An enabled refiner using a separate loader can be ready
                    # before the stop path. Hold independent work until a stop
                    # completes, while allowing the stop and transfer inputs.
                    required = set()
                    pending_inputs = [*stops, *(t["source"] for t in transfers)]
                    transfer_inputs = {t["target"]: t["source"] for t in job.get("transfers", []) if t.get("same_run")}
                    while pending_inputs:
                        node_id = pending_inputs.pop()
                        if node_id in required:
                            continue
                        required.add(node_id)
                        pending_inputs.extend(str(value[0]) for value in self.dynprompt.get_node(node_id)["inputs"].values() if is_link(value))
                        if node_id in transfer_inputs:
                            pending_inputs.append(transfer_inputs[node_id])
                    for pending in self.pendingNodes.keys() - required:
                        # Any reached stop removes all remaining nodes, so one
                        # blocker keeps this branch out of the ready queue.
                        order(self, stops[0], pending)
            except Exception as exc:
                return None, _error(job["control"], exc), exc
        return await original_stage(self)

    @wraps(original_execute)
    async def execute_node(server, dynprompt, caches, current_item, extra_data, executed,
                           prompt_id, execution_list, pending_subgraph_results,
                           pending_async_nodes, ui_outputs, asset_manager):
        job = _job.get()
        if job and job["control"] is not None:
            # A lazy consumer may request the relay after the initial graph was
            # staged. Add its source at that point instead of running it early.
            for transfer in job.get("transfers", []):
                if transfer.get("same_run") and transfer["target"] == current_item and transfer["id"] not in job["copies"]:
                    source = transfer["source"]
                    execution_list.add_node(source)
                    execution_list.cache_link(source, job["control"])
                    order(execution_list, source, current_item)
                    return execution.ExecutionResult.PENDING, None, None
        result = await original_execute(server, dynprompt, caches, current_item, extra_data,
                                        executed, prompt_id, execution_list, pending_subgraph_results,
                                        pending_async_nodes, ui_outputs, asset_manager)
        if not job or result[0] != execution.ExecutionResult.SUCCESS:
            return result
        captures = job["observers"].pop(current_item, ())
        if captures:
            try:
                cache = job["observed_outputs"].pop(current_item, None)
                png = await asyncio.to_thread(encode_first_image, cache, next(iter(captures))[3])
                if current_item in executed:
                    job["pending_last_outputs"].extend(
                        (transfer, png, time.time_ns()) for transfer in job["last_outputs"].get(current_item, ()))
                for key in captures:
                    state = HISTORY.publish(key, png, prompt_id)
                    job["capture_states"][key[1]] = state
                    event = dict(zip(("workflow", "marker", "source", "source_type"), key), history=state)
                    server.send_sync("workflowx_source_history", event)
            except Exception:
                logger.warning("Image SourceX could not cache a capture for node %s", current_item, exc_info=True)
        if job["control"] is None:
            return result
        try:
            for transfer in job.get("transfers", []):
                if transfer["source"] != current_item or transfer["id"] in job["copies"]:
                    continue
                cache = execution_list.get_cache(current_item, job["control"])
                if cache is None:
                    cache = await caches.outputs.get(current_item)
                payload = await asyncio.to_thread(copy_first_image, cache, transfer["source_type"])
                job["copies"][transfer["id"]] = payload
                capture_state = job.get("capture_states", {}).get(transfer.get("source_marker"), {})
                record = dict(transfer, image=payload, workflow=job.get("workflow"), prompt_id=prompt_id,
                              capture_id=capture_state.get("selected"),
                              completed_at=capture_state.get("updated_at", time.time_ns()),
                              session=HISTORY.session)
                job.setdefault("results", []).append(record)
                server.send_sync("workflowx_image_transfer", record, server.client_id)
            # History is durable even if StopX suppresses the private output node.
            ui_outputs[job["control"]] = {"meta": {}, "output": {
                "workflowx_transfers": job.get("results", []), "workflowx_stopped": job["stopped"]}}
            if current_item in job.get("stops", []):
                job["stopped"] = current_item
                tasks = [task for values in pending_async_nodes.values() for task in values
                         if isinstance(task, asyncio.Future)]
                for task in tasks:
                    task.cancel()
                if tasks:
                    await asyncio.gather(*tasks, return_exceptions=True)
                    # Let Comfy's completion callbacks release their external
                    # scheduler blocks before removing the pending nodes.
                    await asyncio.sleep(0)
                execution_list.inhibit_nodes(set(execution_list.pendingNodes) - {current_item})
                ui_outputs[job["control"]]["output"]["workflowx_stopped"] = current_item
                server.send_sync("workflowx_stopped", {"prompt_id": prompt_id, "node": current_item,
                                                       "workflow": job.get("workflow")}, server.client_id)
        except Exception as exc:
            return execution.ExecutionResult.FAILURE, _error(current_item, exc), exc
        return result

    execute_node._workflowx_run_controls = True
    execution.PromptExecutor.execute_async = execute_prompt
    execution.execute = execute_node
    execution.validate_inputs = validate_inputs
    ExecutionList.stage_node_execution = stage
    ExecutionList.cache_update = cache_update


NODE_CLASS_MAPPINGS = {CONTROL: RunControls, BRIDGE: ImageTransferLoader, ADV_BRIDGE: ImageTransferLoaderAdv}
