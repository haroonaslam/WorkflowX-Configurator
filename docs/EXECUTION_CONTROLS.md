# Execution controls and image handoffs

[WorkflowX README](../README.md#segment-runx-and-run-targetx) · [Image loaders](IMAGE_LOADERS.md)

These controls live under **WorkflowX** in the node menu. They select existing nodes through dropdowns instead of adding canvas wires. Choices travel with the saved workflow. Node names and containing subgraph paths identify selections; choose a replacement if a selected node is deleted. The panels support growing and shrinking in the classic and Vue renderers.

Restart ComfyUI and refresh the browser after installing these changes. StopX and automatic image transfers need the WorkflowX backend scheduler integration as well as its frontend. The private execution helpers are managed automatically and are not nodes to configure by hand.

## Segment RunX and Run TargetX

1. Add **Run TargetX** and select an output node, such as Preview Image or Save Image.
2. Add **Segment RunX**. It lists Run TargetX entries from the workflow and reachable subgraphs.
3. Press **▶** beside the desired entry. Its status reports preparation, queueing, execution, and completion or failure.

The submitted prompt contains the selected output and the dependencies it needs, including sources required by an Image TargetX relay. Muted and bypassed nodes can execute in this submitted prompt while their canvas modes stay configured for normal queues.

WorkflowX Set/Get relays, the selected ToggleX input, and Prompt AssemblerX Advanced references are resolved when the path is compiled. Missing dependencies and cycles must be resolved before queueing.

Only one Segment RunX job is monitored at a time in the open workflow. Opening another workflow abandons monitoring, without removing or interrupting the queued job. Use ComfyUI's queue controls to manage submitted jobs.

## StopX

Add **StopX** and select a node in **Stop after**. In a normal queue, the scheduler clears the remaining work once that node finishes successfully and the required relays are ready. The stop is intentional and is recorded separately from an execution failure. Pending async work belonging to that job is cancelled and awaited as part of stopping.

- Cached completion at the selected point counts as reaching it.
- StopX does not enable a muted, bypassed, or unreachable path. An inactive StopX control is ignored.
- Multiple StopX controls are allowed; the first applicable point reached stops the job.
- Segment RunX, ComfyUI queues carrying selected-output targets, and rgthree's selected-output queue ignore StopX.

The scheduler prioritizes the stop path and any required image relays. It holds independent branches such as a refiner with its own image loader, even if they are otherwise ready to run. Nodes needed to reach the stop can still produce files and other side effects.

## Image SourceX and Image TargetX

1. Add **Image SourceX** and select the producer in **Image from**.
2. Add **Image TargetX**, select that SourceX entry, then choose the destination in **Copy to**.
3. Choose the transfer timing and queue the relevant path.

| Role | Supported node types |
|---|---|
| Source | Native Save Image (`SaveImage`), Preview Image (`PreviewImage`), Load Image (`LoadImage`), Load ImageX (`WorkflowX_LoadImageX`), Load ImageX Adv (`WorkflowX_LoadImageXAdv`) |
| Destination | Native Load Image, Load ImageX, Load ImageX Adv |

The transfer uses the first image of the first produced batch. Save/preview sources use their first saved image; loader sources use their actual image output, including advanced-loader transformations. The copied PNG preserves dimensions and alpha where supplied by the source. A separate temporary file is created, leaving the destination's previous image file intact.

### Transfer timing

| Mode | Current job | Destination selection after copying |
|---|---|---|
| **Last output** (default) | Uses the image already selected in the destination loader, including a manually loaded image or a history selection. A missing or expired image needed by the current stage uses the relay for this job only. | A source that produces a new image during a successful job updates the loader at the end. The mode remains **Last output**. |
| **Use in this run** | Runs the needed source path before an executing destination and supplies its result, even if the loader already has an image. | Selects the copied image for later jobs. |

**A muted or bypassed destination still receives the copy** and keeps its mode. In a normal run it receives the image for future use. SourceX and TargetX controls must be active to request the automatic transfer.

Load ImageX Adv automatically selects **Direct** mode and retains its other processing settings. Native Load Image and basic Load ImageX select the copied temporary image without an additional mode switch.

### Ordering and selective runs

After a restart, several temporary images may expire together. With **Last output**, a loader beyond the active StopX boundary can use a validation-only placeholder. It has no image pixels and never enters processing, saved files or history. Run the first stage normally, then use Segment RunX for the next stage. Once a real image arrives, the loader reuses it.

Segment RunX and DetailerX reruns register their jobs with the originating ComfyUI tab. If a saved image reaches Image SourceX but the canvas stays blank after an update, refresh the tab to load the current extension before starting the next run.

Copies needed by a same-run relay are ordered before an applicable StopX. **Last output** transfers are delivered at successful completion, including intentional StopX completion. For repeated refiner runs, queue Stage 1 once, then use Segment RunX for Stage 2 with **Last output** selected. As long as the loader has a usable image, the refiner reuses it and Stage 1 only runs if the refiner otherwise depends on it.

When a destination requires a relay, both normal and selective queues can include the configured source and its dependencies. If the source cannot run or would create a cycle, queue the source separately or select a usable image in the loader. Only one active Image TargetX may write to a particular loader in a given job.

If a required relay fails, the job reports an execution error. A failed Last output copy is logged and leaves the existing selection in place. Successful automatic transfers are recorded in job history so the open workflow can recover a missed update after reconnecting. A newer copy takes precedence over older recovered transfers.

### Session history

Image SourceX keeps up to 10 captures for its selected producer in the current workflow. Use **Previous** and **Next** on Image SourceX to move through them and copy the selected capture to its linked destination loaders, including muted or bypassed loaders. These buttons only update the loader selection. They submit no job and leave loader modes as configured.

History observes images from already queued work without scheduling a source or applying old captures during queueing. The **Previous** and **Next** buttons explicitly apply history entries. Automatic transfers use the mode selected on Image TargetX.

### Persistence and temporary files

Save the workflow to keep the control selections, transfer mode, and received loader selection. Capture history is held in memory and cleared when ComfyUI restarts. Copied images live in ComfyUI's temporary directory. If a file is cleared, choose a persistent image or rerun the source to fill the loader again.

**Image SourceX** is separate from the existing wired **ImageX Source** node. ImageX Source continues to support the advanced loader's manual **From Node → Refresh Image** workflow; see [From Node](IMAGE_LOADERS.md#from-node).
