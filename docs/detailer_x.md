# DetailerX

Find **DetailerX** under **WorkflowX / Image**. Connect MODEL, VAE, CLIP, positive/negative CONDITIONING and IMAGE. Defaults reproduce the post-processing configuration in `Qwen2.1 Viggle Custom.json`.

Visible rows run top to bottom. Open toolbar **Node Settings** to select visible processors. Hiding disables a processor; showing it again starts it off, retaining its advanced settings. Every processor gear also has **Hide processor**. Repeatable custom detailers additionally have a confirmed **Delete custom** action; built-in processors cannot be deleted. An unchanged visibility selection preserves toggles. Drag the row handle to reorder, or focus it and press Arrow Up/Down. Hidden processors retain their positions in the full order. Restore Default Order changes order only. Dialog drafts do not apply until Apply, and Hide deliberately ignores an open draft.

DetailerX has three outputs. `final_image` is the completed chain, including processors placed after DLSS5. `processor_images` is an ordered, named snapshot bundle containing the untouched original and one cumulative image batch for every enabled processor. `detailer_masks` is a diagnostic bundle for **DetailerX Masks**. Disabled and hidden processors are omitted.

Connect `processor_images` to **DetailerX Preview**. Its arrow controls browse enabled processor stages in actual execution order, and its batch arrows browse images within each stage. Compare mode can be Off, Original, or Previous processor, with wipe and side-by-side layouts. Fit/100% and an enlarged overlay are available without adding image sockets to DetailerX. The fullscreen inspector retains stage, batch, and comparison controls and adds Fit, 100%, zoom-in, zoom-out, keyboard navigation, and Ctrl+wheel zoom. Its comparison split follows the mouse across the image instead of using the compact node's slider. The bundle is process-local workflow data, not an ordinary IMAGE; connect `final_image` to standard image nodes.

Connect `detailer_masks` to **DetailerX Masks**. It browses enabled detailers in execution order and overlays diagnostics on the exact cumulative image entering each detailer. Choose **Detector proposal**, **SAM-refined mask**, or **Final blend mask**. For SAM3, the refined view is the raw SAM result before its post-constraint; the final blend view is the constrained and feathered mask actually allowed to change. Overlay color and opacity are adjustable. Batch navigation, fit/100%, enlargement, detector/class/backend information, region counts, and explicit no-detection/zero-denoise states are included. When SAM is disabled, the refined view represents the detector-only mask. Files created by this viewer are temporary previews, not saved outputs.

The toolbar gear opens tabbed node-wide settings: **Flow**, **Seed**, **Prompts**, **Detailers**, and **SAM**. Prompts contains optional node-wide positive and negative text shared by every enabled built-in, catalog, and custom detailer. **Enable Global Prompts** controls both polarities without deleting their saved text; blank fields are inactive even when enabled. Global prompts do not affect the upscaler, realism/finishing processors, or DLSS. Each crop detailer gear is split into **Prompt**, **Sampling**, **Region / Inpaint**, and **SAM**, and remembers its own last-open tab for the browser session. The SAM tab selects **Inherit global SAM**, **Detector only**, or **Override SAM**. A complete override owns its backend, checkpoint, device and loading preference while retaining that detailer's independent thresholds, mode and concept. Select SAM1 (ViT-B/L/H), SAM2.1 (Tiny/Small/Base+/Large), or a registered native ComfyUI SAM3.1 checkpoint.

Hair and Anything are built-in rows and start disabled. **Additional Detailers** in Node Settings opens the concept catalog and can create unlimited UUID-backed custom detailers. A new custom row asks for a display name, copies the current Anything settings, appears visible and starts disabled. Duplicate names and concepts are supported because identity is independent of the label. Hidden custom rows remain available for re-showing; deletion permanently removes only that custom instance. A catalog concept appears once even when several compatible checkpoints exist; choose the checkpoint in its gear. Multi-class YOLO results are filtered by saved class IDs and labels, keeping segmentation masks aligned with their detections. The Anus catalog detailer defaults to `sexual_elements_yolo11m.pt`, its `Asshole` class, native proposal behavior, a tight region/mask configuration, and a constrained replacement prompt; model-profile sampling values still come from the selected preset. Detector selectors show companion TXT information on hover; select an uncatalogued ComfyUI model to inspect it individually, or use **Refresh Detector Mappings** to scan installed checkpoints.

Every crop detailer gear includes **Detector proposal**. **Native** preserves the shaped mask from a SEGM checkpoint and uses a rectangle for ordinary BBOX checkpoints. **Bounding box** forces a solid rectangle from every detection before `bbox_dilation`, including detections from SEGM checkpoints. This gives small targets more editable context without changing the detector checkpoint; the effective rectangle is also shown in DetailerX Masks. Fully text-guided SAM3 ignores this setting because it bypasses Ultralytics.

With SAM3.1, each detailer offers **Refine detector**, **Hybrid**, **BBox controlled**, and **Fully text-guided**. Refine uses the full image with one detector-box prompt at a time and no semantic text. Hybrid uses the full image with the detector box plus the editable mask concept; the box is still a soft SAM3 prompt. BBox controlled crops the source to each detector box, runs concept-guided SAM3 only on that crop, pastes the result back into full-image coordinates, and hard-clips every pixel to the original detector box. Fully text-guided bypasses Ultralytics and searches the full image. Other detector-assisted modes default to **Bounding box** post-constraint, so a SEGM proposal localizes SAM3 without preventing it from replacing an inaccurate shaped mask. **Detector mask** restores strict intersection; **No post-constraint** accepts the complete SAM3 result while retaining the box prompt. The post-constraint selector is hidden for BBox controlled because its hard boundary is mandatory. Catalog concepts provide canonical initial text, and **Use selected class concept** can restore it. The mask concept remains separate from the diffusion enhancement prompt.

All controls serialize in the `settings` JSON input (schema version 9), including node-wide global prompts and their enable state, dynamic detailers, local positive and negative prompts, per-detailer SAM policy/overrides, class filters, visibility, full order, seeds, model identifiers and the selected preset snapshot. Versions 1–6 migrate with blank global prompts; version 7 migrates global prompts as enabled, preserving existing output exactly. Versions 1–5 also migrate with local negative prompting set to **Incoming** and blank text. Earlier SAM, Hair, Anything and realism migrations remain intact. Backend validation disables hidden processors even for API calls. Internal identifiers start with `internal:`; selectors also expose `comfy:` model locations. API callers can omit fields to receive defaults. Unsupported versions and invalid values produce validation errors.

## Image Denoiser

Use this processor for a diffusion pass over the full frame. It keeps the dimensions it receives, including any scaling from earlier processors. Drag it before an upscaler to work at the smaller size or after it to refine the enlarged image. It never uses SAM.

1. Open **Node Settings → Detailers → Visible processors**. Check **Image Denoiser**, click **Apply**, then enable the row. It starts hidden and off.
2. Start with **Denoise 0.10** and one cycle. Try **0.05 to 0.15** for gentle cleanup. Higher values can change faces and shapes. Zero passes the image through.
3. Open the row gear and choose **Region / Blend → Apply to**. Click **Apply** to save. Use **DetailerX Preview** to compare the result with the preceding stage.

| Apply to | What changes | Required detector |
| --- | --- | --- |
| **Whole image** (default) | The entire frame, with no mask or detection | None |
| **Face** | All detected faces together | `ComfyUI/models/ultralytics/segm/face_yolov8m-seg_60.pt` |
| **Subject** | All detected people | `detailer_x/assets/ultralytics/segm/person_yolov8m-seg.pt` in WorkflowX |
| **Background** | The area outside detected people | Same as Subject |

For a regional pass, click the gear beside **Apply to** to adjust [mask settings](#regional-mask-settings). Face, Subject and Background each remember their own detector size, confidence, overlap, grow and feather values. If detection finds nothing or the selection is empty, the processor keeps that frame unchanged, reports the skip and continues the batch. This also applies to Background when no person is found.

**Noise Mask** starts on for regional passes. Leave it on to restrict sampling to the selection. Turn it off to sample the whole frame for context. Either way, only the selected area is blended back. **Noise Mask Feather** softens the boundary during sampling. **Feather** in the mask gear softens the final blend. Inspect the result in **DetailerX Masks**.

Use **Blend Strength** to mix the result with the input, or turn on [Detail-only blending](#detail-only-blending) to transfer texture while keeping the original colour and broad shading. **Tiled Encode** and **Tiled Decode** can reduce VAE memory use. Sampling still processes the full frame, even for a small selection.

**Prompt** controls positive and negative text and guidance. **Sampling** controls seed, seed mode, steps, CFG, sampler, scheduler, denoise and cycles. Global prompts and the global seed override also apply.

Use the row's **Play** button to refine the original input or the latest output. In regional modes, **Reuse Mask** uses the last blend mask for that pass if the region still matches. Changing regions triggers fresh detection. Choose **Remask** after changing detector or mask settings.

## Loading older workflows

Older workflows keep their processor sequence. If the order lacks Image Denoiser, DetailerX inserts it after **Anything** and preserves any saved denoiser settings. Workflows without those settings start with the new row hidden and disabled.

If you see **Invalid processor order** after updating, save any unsaved work separately, restart ComfyUI with the updated package, then hard-refresh the browser (**Ctrl+F5** on Windows) and reopen the workflow. This loads matching browser and server code. You do not need to recreate the node.

## Repeat a processor pass

Open **Node Settings → Detailers → Visible processors** and click **+** beside the stage you want to repeat. The numbered copy appears immediately after its source, with independent settings. Click **Apply**, enable the copy on the node, and drag it to the point where it should run. Each enabled pass receives the cumulative output of the preceding stages. Use **DetailerX Preview** to compare the result before and after the second pass. To remove a copy, click its **−** in Node Settings and apply.

For example, run one colour correction over the whole image and a second one over skin. Model presets also apply sampling settings to copied detailers, including disabled copies.

Show the restoration processors from **Node Settings → Detailers → Visible processors**. Then enable its row and open the gear to set its strength and region.

The normal **Upscaler** gear has a **Strength** slider. Set it to 100% for the full model effect, 0% for a plain resize using the chosen output dimensions and resampling method, or an intermediate value to mix the two. Each Upscaler pass saves its own strength. Older workflows default to 100%.

**Kandinsky ImageSR** and **SeedVR2** are optional. Select them under **Settings → Detailers → Visible processors**, then enable the desired row. Both start hidden and disabled in new and migrated workflows. Use **+** for independent passes. WorkflowX includes both engines and installs their libraries through the root requirements. No other custom nodes are required.

Both default to 1×, 100% strength and Lanczos. Rescale, Resize, rounding and supersampling follow Upscaler. Zero strength skips model loading and downloads. Each batch image runs independently with alpha preserved.

- **Kandinsky ImageSR 2.0** needs native CUDA BF16. Creativity ranges from 0 to 8 and defaults to 6. Higher settings can invent detail. The smallest native scale covering the target (1×, 2× or 4×) runs first, followed by exact resizing. Targets above 4× start from 4×. The BF16 bundle uses the configured Hugging Face cache for `kandinskylab/Kandinsky-ImageSR-2.0`.
- **SeedVR2** defaults to 7B Sharp FP16, LAB color matching, zero input and latent noise and fixed seed 42. Global seeds override local seeds modulo 2³². VAE tiling and CPU offload are automatic. The searchable picker includes ten published variants and local checkpoints from registered seedvr2 paths and `models/SEEDVR2`. They share `ema_vae_fp16.safetensors`.

First active execution fetches only missing published files. Complete local installations run offline. A failed checksum stops the pass and preserves the existing file.

**Deband ESRGAN** defaults to [1× Debandurh_FS Ultra-lite](https://openmodeldb.info/models/1x-Debandurh-FS-Ultra-lite) from DetailerX's local Upscaler assets at **20% strength**. Pick any compatible Upscaler model in its gear. Higher-scale outputs are resized back to the pass input dimensions before blending. If the default checkpoint is missing, install it in `detailer_x/assets/upscale_models` or select an installed model. The checkpoint is provided separately.

**FS LF Smoother** smooths low-frequency luminance while carrying over the original high-frequency detail and color differences. It defaults to **55% strength**, **4 px separation scale**, **40 px smoothing radius**, and a **12/255 tonal threshold**. Adjust **Separation scale** to choose what counts as fine detail, **Smoothing radius** to set the sampling distance, and **Tonal threshold** to limit blending between different tones. Restoration processors start disabled and support Skin, Subject, Background, and Whole image. Compare them separately in the stage preview before combining passes.

**FS Edge-Centered Blend** softens detected tonal transitions on the low-frequency layer. It pairs pixels on opposite sides of each edge and applies equal lightening and darkening while carrying over fine texture. Defaults are **50% strength**, **4 px separation scale**, **20 px blend radius per side**, and **72/255 max edge contrast**. Set **Apply to → Skin** to limit it on a portrait. A feathered mask applies the same weight to both ends of a pair.

## Detail-only blending

Open the row gear, choose **Region / Blend** for Image Denoiser or **Region / Inpaint** for crop detailers, turn on **Detail-only blending**, then click **Apply**. Each pass saves its own settings, including copies and custom detailers. The switch defaults to **off** for both new and existing workflows.

Use this mode to add fine texture while keeping the original colour and broader shading. It uses the same feathered mask as normal blending. **Detail Strength** takes the place of **Blend Strength** while the switch is on. Turn it off to restore your saved normal blend, for example when you want to change the shape of a feature.

| Control | Default | Suggested starting ranges |
| --- | --- | --- |
| Detail Strength | 60% | Try 20–40% for a subtle change, 40–60% for clearer skin texture or 60–80% for more pronounced detail. At 0% the image passes through unchanged. |
| Detail radius (px) | 3 px | Try 1–2 px for fine pores and hairs, 3–5 px for skin texture or 6–10 px for wrinkles and folds. The radius uses pixels in the image entering this pass. |
| Edge Protection | 80% | Try 70–90% if eyelashes or outlines look doubled or too sharp. Use 40–60% for moderate protection or 10–30% to allow more detail near edges. |

For a subtle face refinement, try **Sampling → Denoise** at **0.05**, then start with **30%** detail strength, **3 px** radius and **80%** edge protection. Denoise controls how much the model reworks the crop. Detail Strength controls how much of the resulting texture appears in the image. Use **Refine Original** to compare settings from the same input.

## Regional mask settings

Open the finishing pass gear and choose **Subject**, **Skin**, or **Background** under **Apply to**. Click the gear beside the selector to edit that region's mask. Each pass remembers separate settings for all three regions. **Whole image** bypasses mask detection.

| Control | Default | Effect |
| --- | --- | --- |
| Detector size (px) | 640 | Choose how large a preview to use when finding this region. Try 416 or 512 if 640 misses an area. Use multiples of 32 from 32 to 2048. Your output keeps its original size. |
| Detection confidence | 0.25 | Minimum confidence for a detection, from 0 to 1. Raise it to exclude weaker matches. |
| Overlap threshold (IoU) | 0.70 | Overlap allowed between detections, from 0 to 1. Lower values suppress overlapping detections more aggressively. |
| Grow/shrink mask (px) | 0 | Enter −100 to +100 pixels. Positive values expand the selected region. Negative values contract it. |
| Feather (px) | 0 | Softens the adjusted boundary at the current pass resolution. Zero keeps the edge sharp. |

Subject combines detected person masks. Skin combines detected skin masks. Background inverts the combined person mask before applying grow/shrink and feather. If the detector finds nothing, that frame passes through, including in Background mode. Older workflows carry their saved feather value into each region.

Click **Apply** in the mask dialog to update the pass draft, then **Apply** in the pass settings to save it.

## Detector mappings

Under **Node Settings → Detailers**, choose **Refresh Detector Mappings** after installing a detector. The scan reports inspected, reused, and skipped checkpoints. Open **Edit Detector Mappings**, select the processor concept and checkpoint, choose the classes it should use, and click **Save Mappings**. These mappings are shared across DetailerX nodes on the server. **Use Automatic Mapping** restores the automatic choice for that entry when saved.

## Additional finishing processors

RGB, Gamma, Highlights / Shadows, Color Balance, Kelvin White Balance, Lens Optic Axis, Pixel Perturb, Neural Grain, LUT, Camera Simulator and Multi-Compression start hidden and disabled. Each has its own gear settings. LUTs can come from internal assets or installed LayerStyle LUT folders, without loading that node pack. Camera and compression perform JPEG roundtrips in memory; they do not save JPEG files. Original alpha is retained.

**Highlights / Shadows** has separate **Shadows** and **Highlights** number fields from −100 to +100. Negative values darken the selected tones, positive values brighten them, and 0 is neutral. For example, set Shadows to +25 and Highlights to −20 to lift dark detail and soften bright areas. Both adjustments fade to neutral at middle gray. To soften highlights on skin, select **Skin** under **Apply to**, leave **Shadows** at 0, and enter a negative **Highlights** value. Adjust the skin mask with the adjacent gear. [Regional mask settings](#regional-mask-settings)

Kelvin White Balance corrects a specified source illuminant toward neutral 6500 K: low source temperatures cool the image. 6500 K is an exact no-op. It uses a Kang CCT white-point approximation and Bradford adaptation in linear-light RGB, relative to 6500 K; it is not automatic white balance or tint correction.

Ordinary queues, Resume, timeout resume and retained-input Rerun use the same ordered pipeline. Fixed-seed unchanged stages may reuse cached results; enabled randomized processors realize one seed per execution. Visibility changes to already-disabled processors do not invalidate processing caches. Existing time-based grain retains its realized result for downstream-only changes.

## Model presets

The first row selects family and variant together. Selection applies model-related values to built-in and added crop detailers, including disabled ones. Image Denoiser keeps its own sampling settings. It changes steps, CFG, embedded guidance, sampler/schedule, guide/max size and cycles. It leaves denoise, detectors, SAM, masks, prompts, seeds, toggles, VAE tiling, upscaling, realism and DLSS alone. Denoise is owned by each detailer because it expresses how strongly that detected region may change; switching model profiles never overwrites it. Legacy saved profiles that contain denoise remain loadable, but that obsolete profile field is ignored.

| Preset | Steps | Comfy CFG | Sampler / schedule |
|---|---:|---:|---|
| Qwen 2.1 | 15 | 2 face/breast, 2.5 others | DPM++ 2M / Beta |
| SDXL — Standard | 20 | 5 | DPM++ 2M / Karras |
| FLUX.1 — Dev | 20 | 1 | Euler / Simple, embedded guidance 3.5 |
| FLUX.1 — Schnell | 4 | 1 | Euler / Simple |
| FLUX.2 Klein — 4B/9B Base (separate entries) | 20 | 5 | Euler / Flux2 |
| FLUX.2 Klein — 4B/9B Distilled (separate entries) | 4 | 1 | Euler / Flux2 |
| Z-Image — Base | 25 | 4 | RES Multistep / Simple |
| Z-Image — Turbo | 8 | 1 | RES Multistep / Simple |
| Krea 2 — Raw | 52 | 4.5 | Euler / Krea2 |
| Krea 2 — Turbo | 8 | 1 | Euler / Simple |
| Custom | Current values | Current values | Current values |

The built-in Face / Breast / Pussy / Hand / Foot detailers start with denoise 0.15 / 0.45 / 0.50 / 0.50 / 0.50, guide/max size 1024 and one cycle. The catalog Anus detailer starts at denoise 0.25 with its tuned detector, feather, BBox, SAM, prompt and inpaint defaults. These are editable starting points, not universally optimal settings. Match MODEL, CLIP and VAE yourself; preset selection does not install models, apply Turbo LoRAs or replace upstream attention/sampling patches. Detectable family mismatches produce warnings.

Sources checked 2026-10-03: [official ComfyUI templates](https://github.com/Comfy-Org/workflow_templates/tree/main/templates) (`flux_dev_full_text_to_image`, `flux_schnell`, `image_flux2_klein_text_to_image`, `image_z_image`, `image_z_image_turbo`, `image_krea2_turbo_t2i`), [Krea Raw model card](https://huggingface.co/krea/Krea-2-Raw), and [Krea guidance/schedule conventions](https://huggingface.co/docs/diffusers/api/pipelines/krea2). Krea Raw's published 3.5 guidance equals Comfy CFG 4.5. SDXL 20/5 is a proposed conservative detailing baseline; Qwen values are the user's existing workflow, not a substituted generation recommendation.

**Steps mean actual crop sampling iterations**, preserving the original detailer behavior: build `floor(steps / denoise)` intervals and use the last `steps` intervals. Thus low-denoise sampling differs from a model card's full-noise generation schedule. Distilled presets especially require visual evaluation at your chosen denoise. Flux2 schedules use the encoded latent grid; Krea Raw uses latent 2×2 patch count and resolution-aware exponential shift (0.5 at 256 tokens, 1.15 at 6400). Both end at zero and avoid applying the model shift a second time. Other schedules continue using the supplied model's sampling configuration.

Every detailer has independent positive and negative text plus **Incoming**, **Replace**, and **Concat** modes. Local and global text are encoded with the CLIP connected to DetailerX, so MODEL, CLIP, VAE, and incoming conditioning must belong to a compatible model family. Each nonblank global polarity is encoded at most once per node execution and reused across detailers without mutating incoming conditioning.

| Detailer mode | Positive and negative conditioning order |
|---|---|
| Incoming | incoming → global |
| Concat | incoming → global → local detailer |
| Replace | global → local detailer |

Disabled global prompts and blank global text are skipped. Disabling the control retains both saved fields. A blank local Concat prompt is also skipped. For compatibility, a blank local positive in Replace retains incoming conditioning and appends any enabled global positive after it. A blank local negative in Replace deliberately creates empty local negative conditioning, preceded by any enabled global negative. Model presets never store global or local prompts, and changing global text or its enable state does not mark a preset Modified. CFG is separate from embedded FLUX guidance: CFG 1 makes all negative conditioning ineffective, although the saved global and local negative settings remain available when CFG is raised. With Incoming guidance mode, a single unambiguous incoming guidance value is copied onto global and local encodings; Set and Disabled guidance still apply to every composed block at sampling time.

The preset gear provides shared edits and individual detailer values. **Save and Apply** updates the current node and reusable local library; **Save As** creates an independent preset. Detailer-gear/inline edits are node-local and show **Modified** until explicitly saved. **Restore Built-in Defaults** restores the selected preset's model-related values in the draft, then Save and Apply persists them. Custom presets reset to their embedded saved baseline. Cancel discards the draft.

The library lives at `detailer_x/local/presets.json` (Git-ignored). Writes are validated, atomic and revision-checked. Other nodes keep their snapshots until they explicitly reselect a preset. Workflows/API requests embed all effective values and the snapshot; they execute without the library. Overrides are the difference between effective detailer fields and the snapshot, not a second conflicting settings source. Runtime cache keys ignore preset labels/revisions and depend on effective stage settings.

Controls provide mouseover and keyboard-focus help. Searchable selectors support long names, dialogs stay within the viewport and scroll internally. RGB or RGBA VAE decoding is normalized to RGB before compositing; the original input alpha is restored at outputs rather than replaced with generated alpha.

Intermediate results are held as immutable CPU snapshots in a 2 GiB process-wide LRU cache. Editing Levels reuses earlier realism/detailer results. Model patches, conditioning, global/local prompt changes, asset changes and earlier stage edits invalidate dependent results. A global prompt text or enable-state edit invalidates detailer stages and their downstream stages while preserving reusable upstream results such as upscaling. Unknown mutable dependencies deliberately cause recomputation. **Clear cache** starts a new cache generation for that node on the next queue. Caches are never saved into workflows.

Mixed SAM overrides use a separate two-model process-wide LRU. Opted-in checkpoints are retained offloaded on CPU, only the active spatial SAM moves to GPU, and the least-recently-used checkpoint is evicted when a third is needed. Turning off `keep_model_loaded` prevents retention for that configuration. Clear cache does not unload model weights.

Grain defaults to the original time-based randomness; its gear supports a fixed seed. A cached grain realization remains stable while editing later stages. Detailer seed mode can be fixed or random; randomized seeds are resolved per execution. Node Settings can override every seeded processor with one fixed seed or one execution-wide randomized seed. Local values remain saved but inactive while the override is enabled, and the realized seed appears in execution status.

## Live status and terminal updates

The node footer and terminal show matching, human-readable stage updates, for example `[2/12] Face detailer — Running · Image 1/2 · region 1/3 · pass 1/1 · Sampling step 6/15`. The running row is highlighted; a collapsed realism section highlights its master row. The stage counter includes disabled stages, which are explicitly marked skipped; it is not a time estimate.

Updates identify prompt encoding, detection, SAM masking, crop VAE encode/decode, sampling checkpoints, compositing and DLSS runtime preparation. No-detection and empty-mask pass-throughs are explicit. Terminal lines include the node ID, per-stage elapsed seconds and output size, cached reuse, failures/cancellation, and total completion time. Sampling emits approximately five checkpoints per pass to avoid per-step terminal spam. All status is execution-local and excluded from workflow serialization and cache keys. ComfyUI's native sampler progress remains available for detailed per-step feedback.

## Entry controls and reruns

Choose the toolbar action based on whether you want downstream steps to continue.

| When | Action | Result |
| --- | --- | --- |
| Paused before processing | **✕ Cancel** | Skips detailing once and sends the original image downstream. Pause and Skip keep their saved settings. |
| Processing a normal run, rerun or selective refinement | **■ Cancel run** | Interrupts the current ComfyUI job, including its remaining downstream steps. Other queued jobs stay in the queue. |

**Cancel run** becomes available when DetailerX starts processing. After you click it, the status shows **Stopping at the next safe point…** until ComfyUI can interrupt the operation. Once the status reads **Cancelled** and the job leaves the queue, **Rerun** can reuse the retained input. If ComfyUI reports that it cannot cancel an individual run, update ComfyUI to enable this control.

**Pause** and **Skip** are persistent toggles. Skip takes priority over Pause during ordinary queues and Resume. Enabling Skip while paused releases the input immediately. Bypass returns the original input through `final_image` and an original-only preview bundle through `processor_images`, so downstream nodes can continue.

Resume applies the latest acknowledged settings. While paused, toggle/inline changes and applied gear dialogs synchronize to the server; look for **Changes saved**. Unapplied dialog drafts are excluded. The gear sets minutes from the original entry time (default five), or indefinite waiting. Expiry automatically processes the latest acknowledged settings. An invalid update blocks expiry until corrected. Pause does not stop an already running stage. The current ComfyUI queue job stays open while paused; native interruption remains available.

The entry area contains only the compact toolbar. A single bottom status beside Clear cache shows entry state/countdown, settings acknowledgements, stage progress, completion, and errors. No incoming-image display expands the node. Inspect images using upstream preview nodes or inspect masks with DetailerX Masks. Runtime controls are isolated by browser/workflow/node owner and session token; stale commands are rejected. Refresh/reconnect recovers a retained session when the same browser/workflow identity is available.

**Rerun** always checks that the image socket is connected. If evaluated inputs are retained, it queues only DetailerX and its downstream branch using the retained model/CLIP/VAE, image and conditioning values; the upstream generator is not repeated. If no retained run exists, or the image connection/leaf loader selection changed, it queues the current DetailerX branch: only the ancestors required to evaluate DetailerX plus its downstream consumers. A Load Image → DetailerX iteration therefore does not run an unrelated generation branch. A direct generator → DetailerX connection must evaluate that generator when no matching retained image exists. Missing image connections are reported in the node status.

Rerun explicitly overrides both Pause and Skip for that execution without changing either persistent toggle, uses current applied settings, and preserves stage-cache reuse. Connected savers execute again and may write additional files. This supports iterative output → Load Image → DetailerX passes. Clear cache remains the explicit force-recompute action.

Every visible processor row also has a compact **Play** button for selective refinement. This queues only that processor plus the connected downstream branch; it does not run the other DetailerX processors. **Refine Original** applies the chosen processor to the retained image that originally entered DetailerX. When no retained tensor exists but the IMAGE socket is connected, it instead evaluates only the connected ancestors required to supply that image, then runs the selected processor and downstream consumers. Consequently, a connected Load Image is inexpensive, while a directly connected generator must run if it has not yet produced a retained input. **Refine Output** applies a non-detailer processor to the latest completed result, including the result of an earlier selective refinement, and remains unavailable until such an output exists.

Crop detailer rows add two output choices. **Refine Output — Reuse Mask** reuses that detailer's most recently retained final blend mask, preserving the selected region while resampling it; if no compatible mask is retained, it reports the fallback and performs fresh detection automatically. **Refine Output — Remask** deliberately reruns Ultralytics/SAM on the latest image before sampling. Reused masks are resized to the current image when necessary and separated into connected regions so unrelated detections remain independent. Each successful selective run becomes the new latest output, making repeated local repairs cumulative. A process restart or retained-session eviction removes the source and masks, after which an ordinary DetailerX run is required.

Submission injects internal transparent capture nodes at downstream external-input boundaries. A retained rerun replaces those connections with process-local snapshot sources; it never mutates ComfyUI executor caches. A connected-input run constructs and validates a pruned ComfyUI prompt rather than queueing every output in the canvas. Resolved subgraph IDs work; unavailable/new boundaries or unresolved dynamic mappings produce an actionable error. Use tensor batches, not list-mapped DetailerX inputs. Rerun is disabled while this node is already processing or queued, avoiding overlapping GPU work.

Retained tensors have a separate shared **2 GiB CPU limit**, with up to 32 idle sessions and idle eviction; active/queued sessions are pinned. Model weights are referenced, not copied. Oversized entry batches fail with an actionable message. Unsupported/missing external snapshots reject retained replay; the user can then run the current connected branch. Runtime snapshots, timers, and tokens are not saved in workflow files and disappear on restart; Pause and Skip settings are saved. Effective resumed/rerun settings are included in prompt/PNG metadata under `detailer_x_effective`.

Tests include real ComfyUI executor validation/replay with synthetic inputs (proving retained upstream generation is not repeated), connected-branch pruning, changed Load Image detection, gate transitions, timers, pass-through RGB/RGBA batches, snapshots, and cache/preset regressions. The isolated browser harness simulates entry states for visual checks; it does not execute real diffusion or save user outputs.

## Local assets

The local installation contains the verified 40-pair Ultralytics catalog, legacy detectors, SAM1 B/L/H, SAM2.1 Tiny/Small/Base+/Large, SkinDiffDetail, three NVIDIA runtimes, the caller shim and bridge/host binaries. These model/runtime files are ignored by Git; the SAM2.1 inference implementation and configurations are vendored under Apache-2.0. SAM3.1 is selected from ComfyUI checkpoints and uses core's native `SAM3_Detect`. A fresh source installation needs the Python requirements and its own supplied assets. From the WorkflowX folder, with normal Python:

```powershell
python -m pip install -r detailer_x/requirements.txt
python -m detailer_x.provision --comfy-root /path/to/ComfyUI --ultralytics-source /path/to/ultralytics --download-official-sams
```

For isolated embedded Python, insert the WorkflowX directory into `sys.path` before invoking the provisioning module. The optional SAM flag downloads the seven official SAM1/SAM2.1 checkpoints from Meta's public endpoints, verifies pinned SHA-256 values before atomic installation, and records URL provenance. The provisioning command verifies copied assets and rejects different existing internal assets. External node packs are needed only as sources for the initial native-file copy, never during DetailerX execution.

Windows DLSS5 uses the internal D3D12 bridge in a task-owned native host process and requires a compatible NVIDIA GPU/driver. This isolates NVIDIA runtimes that hang on shutdown; after delivering frames, teardown is bounded and releases the host. Native frame I/O has a 180-second timeout and supports queue cancellation. Linux additionally needs the Wine/DXVK environment required by the bundled backend. Disabling DLSS5 avoids loading its native runtime. No video/audio outputs are included.

At `1x (DLAA / native)`, **Enable DLAA Reconstruction** defaults on. Enabled runs same-resolution DLAA before Feature 18, making Model Preset J/K/L/M applicable without resizing. Disabled sends the source directly to native-resolution Neural Rendering; the selected Model Preset is retained but inactive. Above 1x, the DLSS carrier is mandatory and the checkbox is not shown. The processor-row toggle is the only complete DLSS5 bypass; the former `Style: Off` value migrates to a disabled stage with Style reset to Default.

## Checks

```powershell
python -m pytest tests/test_detailer_x.py tests/test_detailer_x_presets.py --rootdir=tests --confcutdir=tests --import-mode=importlib -q
node --test tests/detailer_x_frontend_test.mjs
python tests/detailer_x_gpu_smoke.py
```

The optional `--sampling-checkpoint` argument performs real diffusion detailing with a supplied ComfyUI-compatible checkpoint. GPU tests use the bundled scikit-image astronaut portrait and do not modify workflows or start a ComfyUI server.

Use `--preset sdxl` to exercise its full sampling step count and `--rgba-vae PATH` for a real Qwen 2.1 RGB/RGBA VAE roundtrip. `python tests/detailer_x_ui_preview.py` serves the real frontend with an isolated graph and temporary preset library at `http://127.0.0.1:8766`; stop with Ctrl+C. This harness does not load or modify user workflows.

Preset update verification: backend RGB/RGBA regressions include ordinary, tiled and OOM-fallback decode; library conflicts, migration and resolution schedules have automated coverage. GPU checks passed SDXL 20-step detailing at 512px crop and the installed Qwen 2.1 RGBA VAE with RGB and RGBA inputs. Other family presets have configuration/schedule tests, **not full-model visual quality validation**. The live ComfyUI process must be restarted, followed by a browser refresh, to load this backend/schema update; do not hot-mix the new frontend with the old backend.

Add `--compare-reference` to compare the face result against a locally installed Impact Pack using the same inputs and seed. This optional test imports reference packs; DetailerX itself does not.

Validated locally on an RTX 5090: all three SAM1 variants, all four SAM2.1 variants, and the original three native SAM3 interaction modes, plus SkinDiffDetail upscaling, detector + SAM, diffusion face detailing (SDXL smoke checkpoint), 1x direct Neural Rendering, 1x DLAA + Neural Rendering with J/M A/B comparison, and DLSS5 1.5×. The 1x smoke test confirmed both that DLAA changes the direct-NR result and that J and M produce different pixels. BBox controlled has automated crop, coordinate, alignment and hard-boundary coverage and still requires a post-restart live GPU smoke test. The controlled face comparison was pixel-identical to Impact Pack. The five realism operations also match the original functions at workflow defaults with a fixed grain seed. Full-resolution Qwen generation plus the complete original chain has not been run as a parity benchmark.
