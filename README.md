# WorkflowX for ComfyUI

![WorkflowX banner](docs/images/workflowx-banner-v5.png)

WorkflowX is a production toolkit for building, configuring, editing, organizing, and reusing ComfyUI workflows. It combines image and video nodes, model and LoRA controls, structured prompting, remote image APIs, reusable workflow libraries, scoped configuration, and canvas utilities in one package.

WorkflowX provides up to 73 user-facing backend nodes, along with XFlows, XPrompts, XNodes, and canvas controls. Available nodes depend on the installed ComfyUI APIs and feature dependencies.

## Latest changes

- [DetailerX Image Denoiser](docs/detailer_x.md#image-denoiser) can refine the whole frame, faces, people or the background at the current image size. Whole image skips detection. All four modes work without SAM.
- [Workflow loading fix](docs/detailer_x.md#loading-older-workflows) restores the missing Image Denoiser entry in older processor orders while keeping the other rows in their saved sequence.

## What's new in 2.1.21

- **DetailerX** adds optional Kandinsky ImageSR 2.0 and SeedVR2 processors, regional mask controls and signed Highlights / Shadows adjustments. [Configure restoration](docs/detailer_x.md).
- **Workflow controls** handle expired temporary images at StopX boundaries. Segment RunX and DetailerX reruns route previews to the tab that started the job. [See execution controls](docs/EXECUTION_CONTROLS.md).
- **Sizes X** calculates dimensions from megapixels and aspect ratio. **RetainX** protects selected regions during latent refinement. NavigatorX synchronizes views by target.
- **Unified AutoPrompter** updates ID Ex Prompt lighting guidance for natural language and JSON.

After updating, install the revised requirements in the ComfyUI environment, restart ComfyUI and refresh the browser tab.

## Capabilities

| Area | What WorkflowX adds | Jump to |
|---|---|---|
| Media input | Thumbnail browsing, temporary image handoffs between workflow stages, masks, visual trimming and cropping, audio repair and conversion | [Image and media loading](#image-and-media-loading) |
| Models | Ordered LoRA stacks and explicit model-component unloading | [Model and LoRA management](#model-and-lora-management) |
| Prompting | Local Codex integration, prompt fragment assembly, model-specific authoring, and structured JsonX tools | [Prompting and JsonX](#prompting-and-jsonx) |
| APIs | Gemini/NanoBanana, Kie, and Atlas image generation/editing | [Remote image APIs](#remote-image-apis) |
| Image tools | Face protection during refinement, interactive compare/edit, deterministic processing, crop/stitch swap bridge | [Image editing, processing, and swapping](#image-editing-processing-and-swapping) |
| Output | H.264, H.265, and AV1 video encoding with optional audio | [Video output](#video-output) |
| Configuration | Config SelectorX, typed Set/Get values, wildcard relay routing, selective execution, stop points, and image handoffs with session history | [Workflow configuration and routing](#workflow-configuration-and-routing) |
| Libraries | XFlows, XPrompts, and XNodes sidebar libraries | [Workflow libraries](#workflow-libraries) |
| Canvas | NavigatorX buttons for nodes, groups, and saved points, plus grouping, replacement, quick mute and bypass, and source selection | [Canvas right-click utilities](#canvas-right-click-utilities) |

## Installation and settings

1. Place this repository in `ComfyUI/custom_nodes/WorkflowX-Configurator`.
2. Install optional dependencies required by the features you use.
3. Restart ComfyUI and refresh the browser.
4. Confirm **WorkflowX** appears in the node menu and **XFlows**, **XPrompts**, and **XNodes** appear in the interface.

WorkflowX settings let you enable or disable XFlows, XPrompts, and XNodes and export or import their local library data. Keep credentials and machine-specific paths out of workflows intended for sharing.

Install Python dependencies using the Python executable that runs ComfyUI. The Image Prompt Library, expanded Kie and Atlas catalog, Prompt AssemblerX, and Quick controls are included from release 2.1.18. NavigatorX, Prompt AssemblerX Advanced, and the updated image handoff controls are included from 2.1.20. See the [feature setup guides](docs/README.md#feature-requirements).

![WorkflowX settings](docs/images/workflowx-settings-overview.png)

All downloadable examples are under [`examples/`](examples/README.md). They contain no bundled media, credentials, personal paths, prompts, or model-library names. Replace the neutral resource placeholders after loading.

## Image and media loading

WorkflowX provides quick and advanced image loaders plus a visual video loader for workflows that need masks, dimensions, trimming, crop/resize controls, or serialized editor state.

![Load ImageX and Load ImageX Adv](docs/images/workflowx-image-loaders.png)

### Load ImageX

**Node ID / category:** `WorkflowX_LoadImageX` · `WorkflowX/Image Loader`

| Inputs and widgets | Type | Required | Behavior |
|---|---|---:|---|
| `image` | image-file combo | Yes | Selects an image from ComfyUI's input directory. |
| Upload and **Browse Thumbnails** controls | UI | — | Uploads a file or opens the searchable thumbnail browser. |

| Outputs | Type | Behavior |
|---|---|---|
| `image` | `IMAGE` | Loaded RGB image batch. |
| `mask` | `MASK` | Alpha-derived mask, or a default empty mask when no alpha is present. |

The backend validates the selected path against ComfyUI's input directory and participates in normal image-file change detection.

### Load ImageX Adv

**Node ID / category:** `WorkflowX_LoadImageXAdv` · `WorkflowX/Image Loader`

| Inputs and state | Type | Required | Behavior |
|---|---|---:|---|
| `image` | image-file combo | Yes | Selects the source image. |
| `workflowx_state` | `STRING` | UI-managed | Serialized advanced resize, crop, mask, and display state. |
| Picker/editor buttons | UI | — | Open thumbnail browsing and advanced image controls. |

| Outputs | Type | Behavior |
|---|---|---|
| `image` | `IMAGE` | Processed image. |
| `mask` | `MASK` | Effective mask. |
| `inverted_mask` | `MASK` | Inverse of the effective mask. |
| `width` | `INT` | Result width. |
| `height` | `INT` | Result height. |

The serialized state travels with the workflow. Use **Normal** for durable input files, **Direct** for temporary uploads, drops, or clipboard images, or **From Node** for manual refresh from **ImageX Source** (`WorkflowX_ImageXSource`). See the [advanced loader guide](docs/IMAGE_LOADERS.md).

### ImageX Source

**Node ID and category** — `WorkflowX_ImageXSource` · `WorkflowX/Image Loader`

Takes an `IMAGE` and returns the same image or batch while capturing it in ComfyUI temp. Insert it before **Save Image** in Stage 1. In Stage 2, select it in **Load ImageX Adv → From Node** and click **Refresh Image**. For a batch, choose the frame to copy. Stage 2 keeps its existing copy until the next successful refresh. [Two-stage setup](docs/IMAGE_LOADERS.md#from-node)

### Load VideoX Adv

**Node ID / category:** `WorkflowX_LoadVideoXAdv` · `WorkflowX/Video`

| Inputs and state | Type | Required | Behavior |
|---|---|---:|---|
| `video` | video-file combo | Yes | Recursively selects or uploads a video in ComfyUI's input directory. |
| `seconds` | `FLOAT` | No | When connected, locks the visual trim range to that duration while allowing the range to slide. |
| `workflowx_state` | `STRING` | UI-managed | Versioned trim, crop, resize, snap, resample, and spatial-padding state. |

| Outputs | Type | Behavior |
|---|---|---|
| `video` | `VIDEO` | Native lazy trim when possible; otherwise a rebuilt trimmed/cropped video preserving source FPS, bit depth, color space, and available audio. |
| `video_frames` | `IMAGE` | The selected frame batch with the same crop and geometry transform. |
| `audio` | `AUDIO` | Trimmed source audio, or `None` for silent sources. |
| `width` | `INT` | Final output width. |
| `height` | `INT` | Final output height. |

The node face provides the full Load ImageX Adv geometry toolset and reflows when mode-specific controls appear. ComfyUI's native video player is the only node-face preview, with a transparent crop overlay attached directly to it; the video picture is reserved for crop interaction and playback starts from the native play control. **Open Timeline** creates a graph-following, canvas-layer-aware floating player with a thumbnail filmstrip, large in/out handles, draggable selection, separate playhead scrubber, editable selection seconds, selection playback, frame/time readouts, lock, minimize, resize, and fullscreen controls. Media outputs are processed only when connected, so width/height-only graphs remain metadata-only. See the [Load VideoX Adv guide](docs/LOAD_VIDEO_X_ADV.md).

### Voice ChangerX

**Node ID / category:** `WorkflowX_VoiceChangerX` · `WorkflowX/Audio`

Transforms a single spoken voice with independent pitch, formant, brightness, breathiness, pitch-variation, and gain controls. Every control has a slider and numeric box, with fine decimal adjustment and Reset all. The only sockets are **source audio**, optional **reference audio**, and the audio output. **Match Reference** compares the connected voices and fills the editable sliders with approximate acoustic matching settings. It queues only the source/reference dependencies and this node. Connect the output to ComfyUI **Preview Audio** and run the workflow to audition. Normal runs use the sliders without rematching. Neutral settings return the original source exactly; transformed output preserves sample rate, duration, batch and channel counts.

Uses local CPU processing through PyWORLD; no model downloads or online services. See the [Voice ChangerX guide](docs/VOICE_CHANGER_X.md) for ranges, installation, and tuning.

### Load AudioX

**Node ID / category:** `WorkflowX_LoadAudioX` · `WorkflowX/Audio`

| Inputs and state | Type | Required | Behavior |
|---|---|---:|---|
| `seconds` | `FLOAT` | No | Locks the processed output to a wired duration, using silence padding or looping when needed. |
| `LoadAudioXState` | `STRING` | UI-managed | Versioned file, trim, conversion, recovery, effect, and destination state. |

| Outputs | Type | Behavior |
|---|---|---|
| `audio` | `AUDIO` | Trimmed and processed float32 PCM master for normal ComfyUI audio nodes. |
| `converted_path` | `STRING` | Absolute path to the MP3 or WAV encoded from that same master. |

The compact face keeps file selection, waveform playback, draggable trim, duration mode, output format, depth/bitrate, channel layout, sample rate, and Repair controls directly on the node. The gear popup holds bounded recovery diagnostics, cleanup presets, gain/normalization/limiting, silence trim, fades, and permanent-save settings. It accepts common audio containers and the first audio stream of video, tolerantly salvages isolated damaged MP3 frames, and applies a narrowly verified recovery for audio-only AAC M4A files whose `stsz` table is truncated but whose metadata and payload prove an exact reconstruction. The source file is never modified. See the [Load AudioX guide](docs/LOAD_AUDIO_X.md).

### View Image (Format)

**Node ID / category:** `WorkflowX_ViewImageFormat` · `WorkflowX/Image`

Passes an image batch through unchanged while providing the standard WorkflowX preview. Automatic mode follows the connected image format; manual mode lets you choose a save format and its relevant quality/compression settings. See the [View Image (Format) guide](docs/VIEW_IMAGE_FORMAT.md).

### Working example

![Image loading and processing workflow](docs/images/workflowx-example-03-image-tools.png)

[Download: image/video loading, processing, and comparison](examples/03-image-loading-processing-and-comparison.json) — select two local images and optionally a video, then inspect masks, processed images, a trimmed/cropped frame batch, the native video preview, and the terminal comparison.

## Model and LoRA management

Load Diffusion Model X keeps preferred diffusion models visible on the canvas and switches between them with a single active selection. LoraX applies a visible, ordered LoRA stack. Unload Models By Type adds an execution dependency for releasing selected model components after the graph stage you choose.

![LoraX and Unload Models By Type](docs/images/workflowx-lorax-unload.png)

### WorkflowX Downloader

**Node ID / category:** `WorkflowX_Downloader` · `WorkflowX/Utilities`

Downloads the WorkflowX runtime assets from `haslam/WorkflowX-DL` directly into the active ComfyUI root. Enable **download all** for the complete bundle, or select any combination of DLSS 5, LUTs, Neural Grain, SAM/SAM2.1, Ultralytics detectors, the DetailerX upscaler, FFmpeg, llama.cpp, SAM3, and AuK. Existing matching files are reused unless **force download** is enabled. A downloaded `vendor/ffmpeg/ffmpeg.exe` is activated immediately through `WORKFLOWX_FORCE_FFMPEG_PATH` and is detected automatically on later ComfyUI starts. The public repository needs no token; `HF_TOKEN` is honored automatically if repository access changes.

The node is intentionally always evaluated when present in an active prompt so it can verify or resume interrupted downloads. Mute or remove it after provisioning if the workflow should not check the Hub on every queue.

Repository maintainers can publish a prepared ComfyUI asset tree with `scripts/upload_comfyui_to_hf.ps1`; the script preserves paths relative to the selected ComfyUI root and reads the write credential from `HF_TOKEN`.

### Load Diffusion Model X

**Node ID / category:** `KVGC_LoadDiffusionModelX` · `WorkflowX/Loaders`

| Inputs | Type | Required | Behavior |
|---|---|---:|---|
| `weight_dtype` | combo | Yes | Uses the choices and behavior exposed by ComfyUI's native Load Diffusion Model node. |
| Diffusion-model rows | UI-managed | Yes | Stores multiple preferred model filenames; exactly one row is active. |

| Outputs | Type | Behavior |
|---|---|---|
| `MODEL` | `MODEL` | The active row loaded through ComfyUI's native `UNETLoader`. |

**Controls:** add, replace, remove, search, refresh, inspect model details, and switch the active model with radio-style toggles. The picker uses LoRA Manager metadata and previews when available, while remaining fully usable from ComfyUI's diffusion-model folders alone. The shared `weight_dtype` control applies to whichever row is active. [Load Diffusion Model X guide](docs/LOAD_DIFFUSION_MODEL_X.md)

### LoraX

**Node ID / category:** `KVGC_LoraX` · `WorkflowX/Loaders`

| Inputs | Type | Required | Behavior |
|---|---|---:|---|
| `model` | `MODEL` | Yes | Base diffusion model. |
| `clip` | `CLIP` | No | Optional text encoder to receive LoRA patches. |
| LoRA rows | UI-managed | No | Searchable LoRA selection plus model/CLIP strengths. |

| Outputs | Type | Behavior |
|---|---|---|
| `MODEL` | `MODEL` | Model with enabled LoRAs applied in displayed order. |
| `CLIP` | `CLIP` | Patched CLIP when supplied. |
| `trigger_words` | `STRING` | Trigger words gathered from enabled rows. |
| `loaded_loras` | `STRING` | Human-readable audit of the applied stack. |

**Controls:** add, remove, reorder, search/select, enable/disable, and refresh LoRA rows. Empty rows are skipped; unavailable filenames are reported instead of silently substituted. [LoraX guide](docs/LORAX.md)

### Load Lora PickerX

**Node ID / category:** `KVGC_LoadLoraPickerX` · `WorkflowX/Loaders`

| Inputs | Type | Required | Behavior |
|---|---|---:|---|
| `model` | `MODEL` | Yes | Base diffusion model. |
| `clip` | `CLIP` | No | Optional text encoder to receive LoRA patches. |
| LoRA rows | UI-managed | No | Native-file selection, epoch choice, enable state, and independent model/CLIP strengths. |

| Outputs | Type | Behavior |
|---|---|---|
| `MODEL` | `MODEL` | Model with enabled LoRAs applied in row order. |
| `CLIP` | `CLIP` | Patched CLIP when supplied. |
| `trigger_words` | `STRING` | Trigger words retained by rows when available. |
| `loaded_loras` | `STRING` | Selected checkpoint filenames and their applied strengths. |

**Controls:** **Pick LoRA** opens the Windows file picker without uploading or copying the selected file. Related epoch, step, checkpoint, or fixed-width numbered files in the same directory become selectable in that row. A row with no related checkpoints shows a disabled **Single** selector. External absolute paths are specific to the current machine. [Load Lora PickerX guide](docs/LOAD_LORA_PICKER_X.md)

### Unload Models By Type

**Node ID / category:** `KVGC_UnloadModelsByType` · `WorkflowX/VRAM`

| Inputs | Type | Required | Behavior |
|---|---|---:|---|
| `model_type` | combo | Yes | Text Encoder, Diffusion Model / UNet, VAE, CLIP Vision, Other, or All loaded models. |
| `device_scope` | combo | Yes | Current device or all devices. |
| `empty_cache` | `BOOLEAN` | Yes | Requests device-cache cleanup after unloading. |
| `trigger` | wildcard | No | Establishes when unloading runs. |
| `model`, `clip`, `vae`, `conditioning` | matching types | No | Optional typed passthrough values. |

| Outputs | Type | Behavior |
|---|---|---|
| `trigger` | wildcard | Preserves the execution dependency. |
| `model`, `clip`, `vae`, `conditioning` | matching types | Typed passthroughs. |
| `status` | `STRING` | Reports what was requested and released. |

### Working example

![Local generation workflow](docs/images/workflowx-example-02-local-generation.png)

[Download: local generation and model management](examples/02-local-generation-and-model-management.json) — Load Diffusion Model X selects the active model, Load ImageX guides Unified Autoprompter X, LoraX participates in sampling, and the generated batch triggers model unloading before Save Video X.

## Prompting and JsonX

### CodeX

**Node ID and category** — `CodeX` · `WorkflowX/Prompting`

CodeX uses the local Codex installation and its existing sign-in, settings, and skills. ComfyUI must listen on loopback and run under the same user account as Codex.

| Control or port | Behavior |
|---|---|
| **Instructions** and **text** | CodeX sends Instructions first, then a blank line and the connected `STRING`. Either input can supply the whole prompt. Mention an installed skill by name, such as `$unified-prompter`. |
| `image_1`, `image_2`, … | Each connected image reveals another socket. Images and frames from input batches are attached in socket and batch order. |
| **Model** and **Reasoning effort** | Choices come from the local Codex catalog. **Use Codex setting** inherits the configured model and effort. An alternate model uses its own default effort unless you select a supported level. |
| **response** | Final Codex reply as a downstream `STRING`. |

**Discard session after response** is enabled by default. Turn it off to keep context for follow-up runs in the same node. Sessions stay in memory and expire after 30 minutes idle. Enable **Reset session on next run** to clear the previous context before queueing, then switch it off if you want to continue the new session.

See the [CodeX recipe](examples/README.md#codex).

### Prompt AssemblerX

**Node ID / category** — `WorkflowXPromptAssemblerX` · `WorkflowX/Prompting`. Requires ComfyUI Autogrow support.

Connect `STRING` outputs to the growing prompt inputs, up to 100 slots. Each connected row has a switch so you can include or exclude its fragment while keeping the wiring. The node joins enabled fragments in numeric slot order.

Both Prompt AssemblerX and Prompt AssemblerX Advanced preserve spaces, tabs and line breaks, including at the edges of each fragment. Whitespace-only fragments count as text. Empty strings and disabled slots are skipped. The separator adds to any existing spacing. Choose **custom** and leave `custom_separator` empty to join fragments exactly as supplied.

Only connected inputs appear in the toggle list, labeled with the connected node's name. The spare input remains available for the next connection without adding an empty toggle row.

| Control or port | Behavior |
|---|---|
| `separator` | **comma + space** (default), **newline** (a blank line between fragments), **space**, **period + space**, or **custom** |
| `custom_separator` | Exact join text when **custom** is selected. Use an empty string for direct concatenation. |
| `disabled_slots` | UI-managed JSON list of disabled slot names such as `["prompt_2"]`. The switches follow connections in the saved workflow and exclude those inputs from the node's upstream evaluation when queued. |
| `assembled_prompt` | Joined `STRING`. Connect it to a text encoder, prompt input, or text display. |
| `debug_info` | `STRING` report with the separator, active count, slot states, short text previews when available, and output length. |

See the [Prompt AssemblerX recipe](examples/README.md#prompt-assemblerx).

### Prompt AssemblerX Advanced

**Node ID / category** — `WorkflowXPromptAssemblerXAdvanced` · `WorkflowX/Prompting`. Requires ComfyUI Autogrow support. It shares Prompt AssemblerX's dynamic inputs, section switches and separators. Wire **`resolved_prompt`** to use the joined text with configured image roles resolved. **`assembled_prompt`** keeps image role tokens for an optional prompt enhancer.

Open **Reference Settings** and choose a wording preset. MiniMax uses `<Picture N>`, Qwen uses numbered plain text, and Klein uses the role description. **Custom** accepts `{n}` for the active image number and `{role}` for the description. Choose an image receiver for numbered references. Custom counts the receiver’s surviving `IMAGE` sockets in displayed order, including unbound inputs. For descriptive text bindings, you can leave the image receiver blank.

Enable a reference binding for a section and set its role token, such as `<BODY_REF>`. For an image binding, also pick the receiver’s image socket and the upstream node to mute. The panel suggests the directly connected source when you select a socket. The section switch and Quick MuteX share the target’s native mute state if both control it. For text bindings, leave the socket and target blank to use the section’s own switch. Use **Required edit base** on an image that must stay enabled and first. The `debug_info` output shows the queued role map.

To resolve references **after** a prompt enhancer, wire `assembled_prompt` through the enhancer and set the optional **Prompt destination** to the node and text input that consume the final prompt. Have the enhancer keep role tokens verbatim. For MiniMax or Qwen, the same conditioning node can receive both images and the final prompt. For Klein with **Set Reference Multi Latent**, pick that node as the image receiver and **CLIP Text Encode** as the optional prompt destination.

Open **Custom Text Bindings** to configure **Find**, **Replace with**, and an optional **Alias** on each row. **Find** matches literal text anywhere in an enabled block. **Replace with** expands `{n}` to `1, 2, 3` and `{a}` to `A, B, C` (continuing with `AA` after `Z`). Each enabled block that matches a Find value counts once.

For example, set **Find** to `SECTION_{n}_FACE`, **Replace with** to `SECTION {n}`, and **Alias** to `{{section:face}}`. Put the Find marker in the Face block and the alias in any block that refers to it. Both expand to the same resolved label. Use a distinct Find marker for a numbered alias when other blocks share a generic marker. These replacements work in both prompt outputs alongside image role tokens.

An unresolved image role such as `<HAND_REF>` or text alias such as `{{section:face}}` stays in the prompt. The workflow continues and reports the unresolved token in `debug_info` and the ComfyUI log. If an alias produces multiple distinct values, it also stays as written.

#### External values and presets

Add **PromptX Externals** (`WorkflowXPromptExternals`) for typed values or **PromptX Externals (Presets)** (`WorkflowXPromptExternalsPresets`) for a reusable library. Both are under **WorkflowX → Prompting**. In the assembler, open **Reference Settings → Externals**, choose the provider node, add exact keys such as `<LIGHTING>`, and save. Each key appears as an editable field on the selected provider. Multiple assemblers can share a provider. Removing the last declaration of a key clears its field and working value.

At queue time the assembler substitutes external values literally, including quotes and line breaks. A blank field inserts an empty string. External values take precedence over local expanders with the same key. Expansion runs once, then local expanders, block-defined replacements, section aliases and image-reference resolution can act on the result. For example, an external value of `Match <FACE_REF>` can become `Match <Picture 2>` in `resolved_prompt`. If an active block uses an external key whose provider is missing, select a provider before queueing. When authoring JSON, include any escaping required by the surrounding JSON string.

On the Presets node, click the **gear beside the tag**. Choose a category and file, then click a preset name or thumbnail to load its text. Edits in the node's text box persist across runs. Use **Edit** on the preset card to change its saved name, value or thumbnail. **Delete** removes that entry. **New file** accepts a category and file name; **Edit file → Delete file** removes the whole library after confirmation. Files and entries have stable IDs, so duplicate display names are supported. **↻ Refresh preset library** reloads changes from disk while the picker is open. Select a preset again to apply its updated text to the node.

**PromptX Externals (Presets)** includes 70 presets across Camera, Framing, Distance, Angle,
Viewpoint, Environment, and Lighting. Shared defaults live in [presets/prompt_externals](presets/prompt_externals).
The picker reads these directly. Saving a change creates a profile-specific version of that file under
`workflowx/prompt_externals_presets` in the ComfyUI user profile. It takes precedence across package updates.
Deleting a file leaves a recovery copy in the profile and hides the default. New default files appear on refresh.

To publish a profile edit as a shared default, run `python scripts/promote_external_preset.py PATH_TO_PRESET_JSON`
from the repository. Review the Git diff and commit the resulting file. This preserves file and entry IDs.

**Auto Add** inserts multiline text before a selected enabled block. Use **Newline** for a line break between the prefix and the block, or **None** to join them directly. **Expanders** replace exact keys such as `{{style}}` with reusable text in blocks and Auto Add prefixes. Both features apply before custom text bindings and image references, so an expander can include a section marker or an image role token.

#### Independent reference switches

In **Reference Settings → Global Ref Control**, add a tag, choose the receiver socket and optionally select an upstream mute target. **Reference enabled** controls the image independently of the text block. **Show on node** exposes that switch on the assembler. A socket-only switch affects the queued receiver inputs. A mute target also changes the target node's mute state. Active images are renumbered using the same rules as block bindings. Save reports an error if a global and a block binding declare the same tag.

**Resolve Assembler References** runs automatically when a prompt destination is configured. For a direct connection, use `resolved_prompt`. The resolver, execution controls, image-transfer loaders and DetailerX replay helpers are developer-only nodes under **WorkflowX → Internal**.

See the [Prompt AssemblerX Advanced recipe](examples/README.md#prompt-assemblerx-advanced).

### Prompt PauseX

**Prompt PauseX** (`WorkflowX_PromptPauseX`, **WorkflowX → Prompting**) pauses execution when its connected `text` input is evaluated. Review or edit the string in the queueing browser and click **Resume** to send it downstream for that run. Bypass the node for unattended queues. [Wiring example](examples/README.md#prompt-pausex)

WorkflowX supports natural or structured prompting from images and text, then provides a connected JsonX toolchain for generating, inspecting, importing, and randomizing structured prompt documents.

### Unified Autoprompter X

![Unified Autoprompter X](docs/images/workflowx-unified-autoprompter-x.png)

The **ID Ex Prompt** profile writes shots for separately supplied character identity or anchored edits to existing images. [ID Ex Prompt guide](docs/UNIFIED_AUTOPROMPTER_X.md#id-ex-prompt)

**Node ID / category:** `UnifiedAutoprompterX` · `WorkflowX/Prompting`

| Inputs and widgets | Type | Required | Behavior |
|---|---|---:|---|
| `target_model`, `generation_type`, `prompt_format` | combo | Yes | Select target-model conventions, a downstream generation path, and natural, tag, or JSON formatting. |
| `nsfw_enabled`, `negative_enabled`, `enable_bbox_json_input`, `enable_text_input` | `BOOLEAN` | Yes | Enable optional path rules and prompt channels. |
| `refresh_vram`, `disable_color_palette` | `BOOLEAN` | Yes | Control model refresh and palette output. |
| `generated_positive`, `generated_negative`, `final_prompt` | `STRING` | UI-managed | Stores generated and user-edited prompt text. |
| `image`, dynamic `image_N` | `IMAGE` | No | Visual references. |
| `bbox_json`, `raw_prompt_text` | `STRING` | No | Structured layout or source text. |
| `ui_state` | `STRING` | UI-managed | Serialized frontend composition state. |

| Outputs | Type | Behavior |
|---|---|---|
| `prompt` | `STRING` | Final selected-format prompt. |
| `positive` | `STRING` | Positive prompt channel. |
| `negative` | `STRING` | Negative prompt channel when enabled. |

**Controls:** one Provider dropdown for Gemini, Grok API, DeepSeek API, OpenAI Compatible, LM Studio, Unsloth Studio, Ollama, or Local GGUF; profile-aware Generation type; Prompt instructions; Detail level; On Generate or On Queue working mode; optional Add audit pass or Audit only validation; reusable character/scene presets expanded with `@tag`; NSFW/negative controls; dynamic Model settings; bounding-box tools; Profile settings; Generate and Cancel. Provider credentials and tuning remain browser-local. MOSS-Image and FIBO 2 support Natural and JSON output for text-to-image and image-to-image. MOSS also has a model-specific BBox layout. Qwen Image 2.1 supports Natural output with an optional negative prompt. See the [complete Autoprompter guide](docs/UNIFIED_AUTOPROMPTER_X.md).

Connected images are optional prompt-authoring evidence and never select the downstream generation path. Image-capable paths switch between with-reference and inferred-reference instructions; text-only paths can inspect connected media and combine visible evidence with the user's description without exposing reference commentary downstream. Standard-profile instructions are Markdown-backed: packaged defaults live under `unified_autoprompter/reference/original`, while the editable runtime copy lives under `reference/current_use`. Profile Settings edits the exact Common, selected Generation Path, Reference Usage, Output Contract, and Image/Video NSFW files without reformatting them. JsonX has an independently managed `reference/original/JsonX` and `reference/current_use/JsonX` subtree with exact editors for paths, conditions, user templates, context templates, presets, and stage contracts. Preview and dispatch share their respective backend payload builders and keep routing metadata out of model-facing text.

**MiniMax H3 Image** supports Natural or JSON authoring for Text to Image and Image to Image. Requested exclusions stay in the positive prompt. The authoring blocks distinguish head orientation, gaze, and expression, and describe garment fit and coverage alongside pose, visibility, and framing. See the [MiniMax H3 Image profile](docs/UNIFIED_AUTOPROMPTER_X.md#minimax-h3-image).

### JsonX visual and template tools

![JsonX visual builder](docs/images/workflowx-jsonx-visual-builder-ui.png)

| Node | Internal ID | Inputs | Outputs | Principal controls |
|---|---|---|---|---|
| JsonX - Visual Builder | `FluxVisualJsonBuilder` | Optional `prompt_json` (`STRING`) | `prompt_json` (`STRING`) | Open builder, schema fields, presets, apply, reset |
| JsonX - Prompt Template Importer | `AFJPromptTemplateImporter` | Optional `template_name`, `source_prompt_json`, `import_report` (`STRING`) | `template_payload_json` (`STRING`) | Open importer, analyze/import, apply, clear |
| JsonX - Template Randomizer | `FluxTemplateRandomizer` | Optional `template_name`, `randomize_rules`, `randomize_rules_help` (`STRING`), `seed` (`INT`) | `prompt_json`, `run_log` (`STRING`) | Template picker, rule editor, seeded randomization |

The builder normalizes JSON before output; the importer reports accepted and skipped fields; the randomizer applies reproducible field choices and emits an audit log. See the [JsonX user guide](docs/afj-awesome-flex-json/USER_GUIDE.md).

### Working example

[Download: JsonX prompt toolchain](examples/06-jsonx-prompt-toolchain.json) — the first lane connects Unified Autoprompter X with its JsonX profile → Visual Builder → Template Importer; the second connects Template Randomizer → a second builder for inspection.

## Remote image APIs

API nodes are deliberately credential-free in shared workflows. Their outputs use ordinary `IMAGE` sockets, so remote generation can feed the same preview, processing, and save nodes as local generation.

### NanoBanana Full API

![NanoBanana API](docs/images/workflowx-nanobanana-api.png)

**Node ID / category:** `NanoBanana_Gemini_2_5_Flash_V2` · `WorkflowX/API`

| Input group | Exact inputs | Type / behavior |
|---|---|---|
| Authentication and model | `api_key`, `model_version` | Private string and supported Gemini image-model combo. |
| Prompting | `prompt`, `system_prompt` | Generation/edit instructions. |
| Sampling and output | `aspect_ratio`, `seed`, `temperature`, `top_p`, `candidate_count`, `resolution`, `timeout_seconds` | Request and output controls. |
| Safety | `safety_harassment`, `safety_hate_speech`, `safety_sexual`, `safety_dangerous` | Per-category blocking policy. |
| Editing/thinking | `edit_mode_enabled`, `show_thoughts`, `thinking_level` | Edit and reasoning controls. |
| Optional media | `mask`, `image_1` … `image_5` | Mask and reference images. |

| Outputs | Type | Behavior |
|---|---|---|
| `image_batch` | `IMAGE` | Returned candidate images. |
| `text_output` | `STRING` | Provider text or response details. |

Empty credentials, provider errors, timeouts, and safety failures are surfaced. See the [NanoBanana API guide](docs/NANOBANANA_FULL_API.md).

### Kie and Atlas Image API X

![Kie and Atlas API nodes](docs/images/workflowx-kie-atlas-api.png)

**Node IDs / category:** `WorkflowX_KieImageAPI`, `WorkflowX_AtlasImageAPI` · `WorkflowX/API`

| Input group | Exact shared inputs | Type / behavior |
|---|---|---|
| Request | `api_key`, `model`, `prompt`, `aspect_ratio`, `image_size` | Provider credential, model, prompt, and dimensions. |
| Polling | `timeout_seconds`, `poll_interval_seconds`, `retrieval_mode` | Submit/poll or force-retrieve behavior. |
| Quality | `quality`, `guidance_scale`, `num_inference_steps`, `media_resolution`, `input_fidelity`, `enable_pro` | Provider/model-aware quality controls. |
| Safety and provenance | `nsfw_checker`, `enable_safety_checker`, `watermark`, `show_payload` | Safety, watermark, and payload visibility. |
| Generation options | `thinking_mode`, `seed_enabled`, `seed`, `enable_sequential`, `output_format`, `enable_web_search`, `enable_image_search`, `background`, `negative_prompt`, `prompt_expansion_mode` | Controls depend on the selected model and generation mode. |
| Custom dimensions | `custom_size_enabled`, `custom_size_auto`, `custom_width`, `custom_height`, `reference_max_edge` | Custom output/reference sizing. |
| References | Dynamic `image_1` … `image_14` | Frontend adds image sockets as references are connected. |

| Node | Outputs | Provider-specific behavior |
|---|---|---|
| `WorkflowX_KieImageAPI` | `image` (`IMAGE`) | Kie submission, polling, pending-task, and retrieval path. |
| `WorkflowX_AtlasImageAPI` | `image` (`IMAGE`) | Atlas submission and retrieval path with its supported model/size catalog. |

The frontend changes visible controls according to the selected model. Pending records allow later force retrieval. See the [Kie and Atlas guide](docs/KIE_ATLAS_API_NODES.md).

### Working examples

![Kie and Atlas workflow](docs/images/workflowx-example-05-remote-apis.png)

- [Anything Swap with NanoBanana](examples/04-anything-swap-with-nanobanana.json) connects a cropped region, crop mask, and swap prompt to the API before stitching the returned image.
- [Kie and Atlas APIs](examples/05-kie-and-atlas-apis.json) uses separate provider branches with an optional shared reference image and output previews.

## Image editing, processing, and swapping

### Retain FaceX

**Node ID and category** — `WorkflowX_RetainFaceX` · `WorkflowX/Image Editing`

Protect faces before a refiner samples the image. Connect the image going to VAE Encode to **original_image**, then insert **Retain FaceX** between the encoder and the refiner's latent input. The node detects all faces, preserves restrictions in any existing latent noise mask, and outputs a face protection mask for preview. **Protection strength** defaults to 100%. **Face margin** and **Feather** adjust the covered area and edge transition in image pixels.

Use the same image for face detection and VAE Encode. Retain FaceX accepts standard four-dimensional image latents and single-frame five-dimensional latents such as the Qwen Image VAE output used in Krea 2 workflows. The refiner must honor ComfyUI's latent noise mask. VAE decoding can still introduce pixel-level differences in protected regions. See the [Retain FaceX recipe](examples/README.md#retain-facex).

### Sizes X

**Node ID and category** — `WorkflowX_SizesX` · `WorkflowX/Utilities`

New nodes open at 200 canvas units wide and resize down to 150. Narrow nodes show **P / L** for orientation. Each settings tab remembers its list, favourites, order, and selected row. The workflow also saves the node's width and height.

Choose a megapixel target and type an aspect ratio in the gear menu. One MP is 1024 × 1024 pixels. Portrait and Landscape flip every preset. Hover a row to see its output after snapping. Exact size accepts pixel dimensions. Connect **width**, **height**, or the batched empty **latent** to your workflow. See the [Sizes X recipe](examples/README.md#sizes-x).

In **Aspect ratios**, add ratios in settings and choose each row's MP target on the node. Click a ratio to select it for output. MP targets sync across portrait and landscape by default. Turn off **Sync MP between portrait and landscape** to set each orientation separately.

### RetainX

**Node ID and category** — `WorkflowX_RetainX` · `WorkflowX/Image Editing`

Protect selected regions during latent refinement. Feed the same image to **original_image** and VAE Encode, then route the encoded latent through RetainX to the sampler. **protection_mask** previews the protected regions in white. Strength, margin, and feather control coverage. A run with no detections passes the latent through.

**Face** uses the Retain FaceX detector. **Auto** uses local YOLO segmentation for **Subject (Person)** and **Skin**, with SAM3 as the fallback. **Head** combines SAM3 head detections with hair masks from YOLO or SAM3. **Custom** takes a short SAM3 label such as `eyeglasses`, `dog`, or `backpack`. Install a compatible SAM3 checkpoint with its text encoder in `ComfyUI/models/checkpoints`. Selecting a checkpoint explicitly uses SAM3 for presets other than Face. See the [RetainX recipe](examples/README.md#retainx).

### DetailerX, Preview, and Masks

Use **Node Settings → Detailers** to duplicate a processor pass or edit detector-to-class mappings. **Highlights / Shadows** has independent signed number fields (−100 to +100). For example, Shadows +25 lifts dark tones and Highlights −20 dims bright tones. Finishing passes can target the whole image, subject, skin, or background. Each regional mask has its own confidence, overlap threshold, grow/shrink, and feather controls in the gear beside **Apply to**. [Regional mask settings](docs/detailer_x.md#regional-mask-settings) [Repeat a processor pass](docs/detailer_x.md#repeat-a-processor-pass) · [Detector mappings](docs/detailer_x.md#detector-mappings)

**Node IDs / category:** `WorkflowX_DetailerX`, `WorkflowX_DetailerXPreview`, `WorkflowX_DetailerXMasks` · `WorkflowX/Image`

To try **Image Denoiser**, open **Node Settings → Detailers → Visible processors**, show the row, click **Apply** and enable it. Start with **Whole image** and **Denoise 0.10**. Open **Region / Blend** in the row gear to limit changes to **Face**, **Subject** or **Background**, or to transfer only fine detail. [Settings and model requirements](docs/detailer_x.md#image-denoiser)

To try **Kandinsky ImageSR** or **SeedVR2**, open **Settings → Detailers → Visible processors**, show the processor and enable its row. Both start hidden and disabled. They reuse installed models and download missing files on first use. No separate upscaler nodes are required. Leave the scale at 1× to keep the input dimensions.

DetailerX runs an ordered, draggable chain of upscaling, class-aware SAM detailers, realism processors, and DLSS5. It accepts MODEL, VAE, CLIP, positive/negative CONDITIONING, and IMAGE, then returns `final_image`, structured `processor_images`, and `detailer_masks`. Global SAM is the inherited default; each crop detailer can use its detector directly or override SAM1, SAM2.1, or SAM3. SAM3 includes BBox-controlled crop isolation for concept guidance inside each detector box. Repeatable custom detailers support detector-free, fully text-guided SAM3 concepts. Connect `processor_images` to DetailerX Preview and `detailer_masks` to DetailerX Masks to inspect cumulative stages and detector, raw SAM, and final masks. The [DetailerX guide](docs/detailer_x.md) covers global prompts, stage reruns, and DLAA reconstruction.

To refine skin, hair or other fine textures, open a crop detailer's gear and turn on **Region / Inpaint → Detail-only blending**. Each pass starts with this option off. Turning it off restores the saved **Blend Strength**. [Detail-only blending and suggested settings](docs/detailer_x.md#detail-only-blending)

During processing, **■ Cancel run** stops the current ComfyUI job at the next interruption point, including any remaining downstream steps. Other queued jobs stay in the queue. While paused, **✕** passes the original image downstream. [Entry controls and reruns](docs/detailer_x.md#entry-controls-and-reruns)

### Image ProcessorX

![Image ProcessorX](docs/images/workflowx-image-processor-x.png)

**Node ID / category:** `WorkflowX_ImageProcessorX` · `WorkflowX/Image Compare`

| Inputs and state | Type | Required | Behavior |
|---|---|---:|---|
| `image1` | `IMAGE` | Yes | Primary image. |
| `image2` | `IMAGE` | No | Optional second layer/image. |
| `operation_mode` | Continue / Pause | Yes | Executes immediately or pauses for interactive editing. |
| `output_image` | O1 / O2 / O3 | Yes | Selects source one, source two, or composed output. |
| `processor_state` | `STRING` | UI-managed | Versioned, normalized edit recipe. |

| Outputs | Type | Behavior |
|---|---|---|
| `image` | `IMAGE` | Selected or composed result. |

**Controls:** open editor, apply/continue, reset, layer order, opacity, adjustments, curves, presets, and save/session actions. State is validated server-side so a reloaded workflow renders deterministically. [Image ProcessorX guide](docs/IMAGE_PROCESSOR_X.md)

### Image Compare Edit X

![Image Compare Edit X](docs/images/workflowx-image-compare-edit-x.png)

**Node ID / category:** `KVGC_ImageCompareEditX` · `WorkflowX/Image Compare`

| Inputs | Type | Required | Behavior |
|---|---|---:|---|
| `image1` | `IMAGE` | Yes | First comparison image. |
| `image2` | `IMAGE` | Yes | Second comparison image. |

| Outputs | Type | Behavior |
|---|---|---|
| None | — | Terminal interactive output node; browser-side edits do not emit a downstream tensor. |

**Controls:** comparison divider, preview navigation, layers, masks, blend mask, brush, adjustments, curves, reset, copy, and save. [Editor guide](docs/IMAGE_COMPARE_EDIT_X_EDITOR.md)

### Anything Swap bridge

![Anything Crop and Stitch](docs/images/workflowx-anything-swap.png)

#### Anything Crop For Swap

**Node ID / category:** `AnythingCropForSwap` · `WorkflowX/Anything Swap`

| Input group | Exact inputs | Behavior |
|---|---|---|
| Source | `image`; optional `mask`, `caption` | Source image plus optional precomputed mask/caption. |
| Detection | `use_sam3`, `sam3_prompt`, `sam3_checkpoint`, `threshold`, `refine_iterations`, `keep_model_loaded`, `select_mode`, `object_index` | Optional SAM3 object selection. |
| Geometry | `expand_factor`, `expand_pixels`, `force_square`, `padding`, `edge_handling`, `resize_mode`, `target_size`, `upscale_method`, `downscale_method` | Crop and resize policy. |
| Mask/prompt | `mask_grow`, `mask_blur`, `swap_prompt` | Final crop mask and downstream edit instruction. |

| Outputs | Type | Behavior |
|---|---|---|
| `crop` | `IMAGE` | Selected crop. |
| `crop_mask` | `MASK` | Crop-space mask. |
| `swap_prompt` | `STRING` | Prompt passthrough. |
| `source_masked` | `IMAGE` | Source with selected region visualized/masked. |
| `stitch` | `SWAP_STITCH` | Geometry payload consumed by Anything Stitch. |
| `detected` | `BOOLEAN` | Whether a usable region was found. |

#### Anything Stitch

**Node ID / category:** `AnythingStitch` · `WorkflowX/Anything Swap`

| Inputs | Type | Required | Behavior |
|---|---|---:|---|
| `stitch` | `SWAP_STITCH` | Yes | Crop geometry from Anything Crop. |
| `swapped` | `IMAGE` | Yes | Edited/replaced crop. |
| `mask_override` | `MASK` | No | Optional replacement mask. |
| `size_mismatch`, `mask_mode`, `feather`, `color_match`, `color_match_method`, `color_match_strength` | widgets | Yes | Resize, mask, feather, and color-matching policy. |

| Outputs | Type | Behavior |
|---|---|---|
| `image` | `IMAGE` | Stitched full image. |
| `changed_mask` | `MASK` | Effective changed region. |

See the [Anything Swap guide](docs/ANYTHING_SWAP_BRIDGE.md).

### Working examples

![Anything Swap workflow](docs/images/workflowx-example-04-anything-swap.png)

- [Image loading, processing, and comparison](examples/03-image-loading-processing-and-comparison.json)
- [Anything Swap with NanoBanana](examples/04-anything-swap-with-nanobanana.json)

## Video output

![Save Video X](docs/images/workflowx-save-video-x.png)

### Preview Video X

**Node ID / category:** `WorkflowX_PreviewVideoX` · `WorkflowX/Video`

| Inputs | Type | Required | Behavior |
|---|---|---:|---|
| `video` | `VIDEO` | Yes | Native ComfyUI video displayed as an animated in-node player. |
| `save_output` | `BOOLEAN` | Yes | Off writes only the temporary preview; on also makes the encoded MP4 a persistent output. |
| `filename_prefix` | `STRING` | Yes | Relative preview/output name prefix. |

| Outputs | Type | Behavior |
|---|---|---|
| `video` | `VIDEO` | Passes the original video through unchanged. |
| `filenames` | `VHS_FILENAMES` | Describes the temporary or saved preview file. |

The node always materializes the minimum MP4 needed for ComfyUI's player. With **save output** off that file lives in the temporary directory; with it on the same preview is written to the normal output directory. H.264 previews of odd-sized videos receive at most one black pixel on the right or bottom to satisfy the codec; the pass-through `VIDEO` remains unchanged.

### Save Video X

**Node ID / category:** `WorkflowX_SaveVideoX` · `WorkflowX/Video`

| Inputs | Type | Required | Behavior |
|---|---|---:|---|
| `images` | `IMAGE` | Yes | Image batch encoded as frames. |
| `audio` | `AUDIO` | No | Optional audio stream. |
| `vae` | `VAE` | No | Optional compatibility input. |
| `frame_rate`, `filename_prefix`, `format` | widgets | Yes | Timing, relative output prefix, and H.264/H.265/AV1 container. |
| `crf_quality`, `pixel_format`, `color_range` | widgets | Yes | Codec quality and pixel/color policy. |
| `save_metadata_preview_image`, `audio_bitrate`, `audio_filters`, `save_output` | widgets | Yes | Metadata preview, audio encoding, filters, and preview/output destination. |

| Outputs | Type | Behavior |
|---|---|---|
| `Filenames` | `VHS_FILENAMES` | Encoded file descriptors compatible with video-preview consumers. |

Frame shape, codec settings, and FFmpeg availability are validated at execution. [Save Video X guide](docs/SAVE_VIDEO_X.md)

### Working example

The [local generation and model management workflow](examples/02-local-generation-and-model-management.json) turns a generated batch into video and uses the batch as the trigger for model unloading before encoding.

## Workflow configuration and routing

Config SelectorX is WorkflowX's integrated configuration system. Its **Scopes** and **Configs** buttons manage native ComfyUI groups directly; the previous separate configurator nodes are not part of current workflows.

![Config SelectorX](docs/images/workflowx-config-selector-x.png)

### Config SelectorX

**Node ID / category:** `KVGC_ConfigSelectorX` · `WorkflowX/Workflow Config`

| Inputs and state | Type | Required | Behavior |
|---|---|---:|---|
| `selected_config` | `STRING` | Yes | Active named configuration. |
| `console_output` | no / yes | Yes | Enables resolution diagnostics. |
| `selectorx_state` | `STRING` | UI-managed | Versioned scopes, configurations, group modes, mute state, and bypass state. |

| Outputs | Type | Behavior |
|---|---|---|
| None | — | Configuration controller; it changes scoped node participation and Get resolution. |

![Config SelectorX scopes](docs/images/workflowx-config-selector-x-scopes.png)

![Config SelectorX configurations](docs/images/workflowx-config-selector-x-configs.png)

**Controls:** **Scopes** assigns each native group to configuration, selector-mute, selector-bypass, or ignore behavior. **Configs** creates named configurations and assigns Active, Bypass, Mute, or Ignore per controlled group. One initialized Config SelectorX on the root canvas controls the root and every reachable nested subgraph. Nested selectors are ignored with a warning, and multiple initialized root selectors block queueing. Subgraph group settings are definition-wide. State remains schema version 1 and is stored in workflow JSON. [Config SelectorX guide](docs/CONFIG_SELECTOR_X.md)

Every non-empty group name must be unique across the reachable workflow (Unicode-normalized, trimmed, and case-insensitive for collision checks). Blank groups are unmanaged. Duplicate names are reported with readable locations and block queueing until renamed; repeated instances of one shared subgraph definition still represent one logical group.

### Typed Set/Get values

![Representative typed Set/Get nodes](docs/images/workflowx-config-typed-nodes.png)

Set nodes publish a keyed value from their scoped group and intentionally have no output. Get nodes resolve the selected candidate and expose it to the execution graph. `resolved_value`, `resolved_config`, and `resolved_digest` are visible but UI-managed provenance fields on every typed Get node.

| Pair | Internal IDs | Set contract | Get output |
|---|---|---|---|
| Integer | `KVGC_SetInt`, `KVGC_GetInt` | `key: STRING`, `value: INT`; no outputs | `int: INT` |
| Float | `KVGC_SetFloat`, `KVGC_GetFloat` | `key: STRING`, `value: FLOAT`; no outputs | `float: FLOAT` |
| String | `KVGC_SetString`, `KVGC_GetString` | `key: STRING`, `value: STRING`; no outputs | `string: STRING` |
| Multiline text | `KVGC_SetText`, `KVGC_GetText` | `key: STRING`, `value: STRING`; no outputs | `text: STRING` |
| Boolean | `KVGC_SetBoolean`, `KVGC_GetBoolean` | `key: STRING`, `value: BOOLEAN`; no outputs | `boolean: BOOLEAN` |
| Sampler | `KVGC_SetSampler`, `KVGC_GetSampler` | `key: STRING`, sampler combo `value`; no outputs | `sampler_name`: live ComfyUI sampler combo |
| Scheduler | `KVGC_SetScheduler`, `KVGC_GetScheduler` | `key: STRING`, scheduler combo `value`; no outputs | `scheduler`: live ComfyUI scheduler combo |

Sampler and scheduler values are validated against the running ComfyUI installation. Typed values, Relay, Dimensions, and Reference all resolve a trimmed, case-sensitive key independently by family. The first non-empty tier wins:

| Priority | Active Set candidates |
|---:|---|
| 1 | Ungrouped root Sets, including Sets in root groups scoped to **Ignore** |
| 2 | Root Sets inside exactly one controlled group |
| 3 | Sets in any reachable subgraph |

Get location does not change precedence. Muted/bypassed Sets and Sets below inactive subgraph wrappers are excluded. More than one candidate in the winning tier is a hard error; duplicate candidates in a shadowed tier are warnings. Each shared-subgraph runtime instance counts separately, because its promoted values can differ. Keys in different families never collide. Full nested execution IDs are used for routing and typed provenance.

### Relay routing

![Set Relay and Get Relay](docs/images/workflowx-relay-routing.png)

| Node | Internal ID | Inputs | Outputs | Behavior |
|---|---|---|---|---|
| Set Relay | `KVGC_SetRelay` | `value` (wildcard), `key` (`STRING`) | `value` (wildcard passthrough) | Publishes a scoped object while optionally keeping it on the local execution path. |
| Get Relay | `KVGC_GetRelay` | `key` (`STRING`), optional fallback `value` (wildcard) | `value` (wildcard) | Resolves the selected routed object or returns the connected fallback. |

### Dimension routing

Set/Get Dimensions relays a keyed width-and-height pair through the same configuration-aware selection mechanism. The pair has no mute controls.

| Node | Internal ID | Inputs | Outputs | Behavior |
|---|---|---|---|---|
| Set Dimensions | `KVGC_SetDimensions` | `key` (`STRING`), `width` (`INT`), `height` (`INT`) | `width` (`INT`), `height` (`INT`) | Publishes and locally passes through both dimensions. Values default to 1024 and are constrained to 1–16384. |
| Get Dimensions | `KVGC_GetDimensions` | `key` (`STRING`), optional direct `width` and `height` inputs | `width` (`INT`), `height` (`INT`) | Resolves both values from the selected Set Dimensions or uses both directly connected fallbacks. |

### Reference routing with independent mute controls

Set/Get Reference routes images, audio, video, or any other connected ComfyUI object through the same keyed, configuration-aware selection used by Relay. Unlike Relay, each Get Reference can apply ComfyUI's native Mute mode to its own branch while the prompt is serialized.

| Node | Internal ID | Inputs | Output | Behavior |
|---|---|---|---|---|
| Set Reference | `KVGC_SetReference` | `value` (wildcard), `key` (`STRING`), `mute` (`BOOLEAN`, default `false`) | `value` (wildcard passthrough) | Always passes its local value through. When `mute` is true, every matching Get Reference is omitted from the API prompt using native ComfyUI mute semantics. |
| Get Reference | `KVGC_GetReference` | `key` (`STRING`), `mute` (`BOOLEAN`, default `false`), optional fallback `value` (wildcard) | `value` (wildcard) | Resolves the selected Set Reference. When its independent mute is true, that Get node is omitted from the API prompt exactly like manually muting the node. |

Set Reference mute applies only to Get Reference nodes with the same key. Muting one Get Reference does not affect its siblings, and the Set Reference output remains usable directly in either mute state.

### Working example

![Configuration and routing workflow](docs/images/workflowx-example-01-configuration.png)

[Download: configuration and routing](examples/01-configuration-and-routing.json) — Draft and Final native groups provide typed values and alternative model relays; resolved values drive real sampler and text-encoding inputs.

The larger [advanced configured production workflow](examples/07-advanced-configured-production.json) shows the same relay pattern inside a model → LoRA → sampler → cleanup → video pipeline.

### Segment RunX and Run TargetX

Add **Run TargetX** (`WorkflowXRunTargetX`) from the WorkflowX menu and choose an output node. Add **Segment RunX** to display the available targets, then press **▶** beside the path you want to run. Labels use node names and subgraph paths.

Segment RunX submits the selected output and its dependencies, including sources needed by an Image TargetX relay. The queued path can use muted or bypassed nodes while their canvas modes stay as configured for normal queues. WorkflowX relay routing, ToggleX selection, and Prompt AssemblerX Advanced references are resolved for the submitted path. One Segment RunX job is monitored at a time per open workflow. Switching workflows stops monitoring and leaves the queued job in ComfyUI's queue.

### StopX and image transfers

**StopX**, **Image SourceX**, and **Image TargetX** are free-floating controls under `WorkflowX`; they need no canvas wires. Selections are saved with the workflow, include reachable subgraph paths, and the panels can be resized in both node renderers.

- **StopX** selects the last step of a normal queue and holds independent branches, such as a refiner with its own loader, while the stop path and required image relays run. A cached completion counts. Segment RunX and supported selected-output queues ignore StopX.
- **Image SourceX** captures the first image from a native Save Image, Preview Image, Load Image, Load ImageX, or Load ImageX Adv node. **Previous** and **Next** let you apply one of the last 10 captures to linked loaders without queueing. Restarting ComfyUI clears that history.
- **Image TargetX** selects a SourceX and destination loader. **Last output** uses the image already selected in the destination. A subsequent successful source run updates the loader for future runs. If the destination has no usable image, the current job can fetch an image from the configured source without changing the saved mode. **Use in this run** relays the source result from the current job whenever the destination executes.

A muted or bypassed destination still receives copies and retains its mode. Load ImageX Adv switches to **Direct** mode. The transferred PNG preserves the source dimensions and alpha where available. Restart ComfyUI and refresh the browser after installing changes to the execution controls.

See [execution controls and image handoffs](docs/EXECUTION_CONTROLS.md) for setup, selective-run behavior, ordering limits, and temporary-file lifetime.

## Workflow libraries

These are sidebar features rather than executable nodes, so they are demonstrated as interface workflows instead of artificial JSON nodes.

### XFlows

XFlows organizes ComfyUI workflows with folders, list/card views, tags, favorites, search, move tools, duplicate detection, and trash handling without changing the workflow JSON format.

![XFlows hierarchy](docs/images/workflowx-xflows-hierarchy-overview.png)

![XFlows search](docs/images/workflowx-xflows-search-filter.png)

[XFlows guide](docs/XFLOWS.md)

### XPrompts

XPrompts stores searchable prompts and reusable preset blocks for insertion and editing. It complements structured JsonX workflows without forcing prompt text into a workflow graph.

**Image Prompt Library:** scan local images or folders for embedded ComfyUI prompts, group matching prompts with thumbnails, browse their images, search, and copy. Launch it independently with `Launch Image Prompt Library.cmd`, or use **Open image prompt library** in XPrompts. [Setup and extraction details](docs/image-prompt-library.md).

![XPrompts library](docs/images/workflowx-xprompts-prompt-list.png)

![Expanded XPrompts presets](docs/images/workflowx-xprompts-presets-expanded.png)

[XPrompts guide](docs/XPROMPTS.md)

### XNodes

XNodes saves reusable nodes, selections, and native groups. Group snippets preserve selected ComfyUI groups, group geometry and styling, contained nodes, widget values, and links whose endpoints are both inside the saved selection.

![XNodes library](docs/images/workflowx-xnodes-node-list.png)

![XNodes group save dialog](docs/images/workflowx-xnodes-save-dialog.png)

[XNodes guide](docs/XNODES.md)

## Canvas right-click utilities

WorkflowX adds grouping, replacement, and quick mode actions to context menus. NavigatorX adds directions between locations in a workflow.

![WorkflowX context-menu utilities](docs/images/workflowx-context-menu-utilities.png)

### WorkflowX: Add to group

- If the clicked node is part of the current selection, all selected nodes are placed in one native ComfyUI group.
- If the clicked node is not selected, only that node is grouped.
- Group bounds use ComfyUI's **Group Selected Nodes Padding** setting, with a safe default when the setting is unavailable.

![Nodes added to a native group](docs/images/workflowx-add-to-group-result.png)

### WorkflowX: Replace node...

The searchable dialog lists every registered node except the current class and can be filtered by display name, internal class, or category.

![WorkflowX replacement search](docs/images/workflowx-replace-node-dialog.png)

On replacement, WorkflowX preserves position, colors, mode, flags, a custom title, and a size large enough for the replacement. Matching widget names are copied. Input and output slots are matched by name and compatible type first, then by compatible type. Wildcard sockets are supported.

Incompatible links are skipped rather than forced, and a result notification reports kept links, skipped links, and copied widget values. Arbitrary node-specific hidden properties are not guaranteed to transfer.

![Replacement result](docs/images/workflowx-replace-node-result.png)

### NavigatorX

**Frontend node / category** — `NavigatorX` · `WorkflowX`. Place compact buttons anywhere on the canvas. Each one jumps to a saved target on the open canvas, including inside a subgraph. Target a node from its right-click menu, a group from its title bar, or an exact location with **WorkflowX: Add NavigatorX canvas point**. Right-click empty canvas or empty space inside a group to create a named point and its linked button.

Use the gear to pick a target, change the display name, set left and top padding, and keep the current zoom or set a fixed percentage. Padding is measured from the top-left of the visible canvas and accepts negative values. Multiple buttons can target the same location with their own views. They share an optional shortcut from **0–9**. The shortcut and toolbar menu use the button marked **Use for shortcut and toolbar**. Numbers assigned to other targets are shown as unavailable.

Use **Duplicate** or copy and paste to create another button. Shift-click to select multiple buttons and drag one to move the selection together. **WorkflowX: Arrange NavigatorX buttons** lays out selected NavigatorX buttons vertically, horizontally, or in a grid with configurable rows and columns. Each layout uses a one-pixel canvas gap. Use **Manage canvas points…** in the toolbar menu to delete a point and keep its buttons available to reassign. See the [NavigatorX guide](docs/NAVIGATOR_X.md).

### Quick MuteX and Quick BypassX

Right-click a target and choose **WorkflowX: Add to Quick MuteX** or **WorkflowX: Add to Quick BypassX**. The action adds it to the corresponding panel on the main canvas and creates the panel when needed. Targets can be on the main canvas or in a reachable subgraph. Turning a row off applies ComfyUI's native Mute or Bypass mode. Turning it on sets the target to Active. Removing a row leaves the target in its current mode. Config SelectorX can still apply its configured group modes when queueing.

Both individual nodes and groups are supported. Use the node context menu for a node and the separate group context menu for a group. Group rows apply the mode to the group's current members. The menu action only adds a target; the panel toggles remain the controls. Added targets persist in the saved workflow.

Each panel has its own saved target list. Right-click additions go to the first panel of that type. If several panels share a target, each reflects its current mode.

### Quick ToggleX and ToggleX Controller

Add **ToggleX Controller** (`WorkflowXToggleXController`, category `WorkflowX`) where you need to choose among alternative sources. Connect up to 100 compatible inputs and wire the **selected** output to the consumer. Add **Quick ToggleX** from the WorkflowX node menu on the main canvas and pick a source in the controller's dropdown. The dashboard lists controllers on the main canvas and in reachable subgraphs. Repeated instances of one subgraph definition share its controller selection.

The selection is saved with the workflow. Queueing passes only the selected input to the controller, so an unselected branch can still execute if it has another consumer. If a selected connection disappears, choose another source before queueing. ToggleX Controller requires ComfyUI Autogrow and MatchType support. Quick ToggleX, Quick MuteX, and Quick BypassX are frontend panels.

Multiple Quick ToggleX panels on the main canvas show the same controllers and share their selections.

See the [Quick controls recipe](examples/README.md#quick-controls).

## Examples

| Workflow | Demonstrates | Execution |
|---|---|---|
| [Configuration and routing](examples/01-configuration-and-routing.json) | Config SelectorX, every typed Set/Get pair, Relay, real consumers | Model-dependent |
| [Local generation and model management](examples/02-local-generation-and-model-management.json) | Load Diffusion Model X, Load ImageX, Unified Autoprompter, LoraX, unload ordering, Save Video X | Model/resource-dependent |
| [Image loading, processing, and comparison](examples/03-image-loading-processing-and-comparison.json) | Both loaders, masks, Image ProcessorX, Image Compare Edit X | Local images required |
| [Anything Swap with NanoBanana](examples/04-anything-swap-with-nanobanana.json) | Advanced loader, crop, remote edit, stitch, previews | API-dependent |
| [Kie and Atlas APIs](examples/05-kie-and-atlas-apis.json) | Separate provider branches with previews | API-dependent |
| [JsonX prompt toolchain](examples/06-jsonx-prompt-toolchain.json) | Unified JsonX, builder, importer, randomizer | Partly local/profile-dependent |
| [Advanced configured production](examples/07-advanced-configured-production.json) | Sanitized production pattern using configuration, relay, LoRA, cleanup, and video | Model-dependent |

![Advanced configured production workflow](docs/images/workflowx-example-07-production.png)

## Acknowledgements

WorkflowX Configurator is built for the [ComfyUI](https://github.com/Comfy-Org/ComfyUI) ecosystem and benefits from the ideas, conventions, and open work shared across its custom-node community. The project as a whole, not only the nodes named below, reflects that wider ecosystem. Particular thanks go to:

- [ComfyUI-Pixaroma](https://gitlab.com/pixaroma/comfyui-pixaroma) for Sizes Pixaroma, the basis for Sizes X, and for the adjustment behavior adapted for Image Compare Edit X. [Sizes Pixaroma MIT license](vendor/Sizes-Pixaroma-LICENSE.txt)
- [ComfyUI-Curve](https://github.com/aiaiaikkk/ComfyUI-Curve) for the curve-editor interaction model adapted for Image Compare Edit X.
- [ComfyUI-Lora-Manager](https://github.com/willmiao/ComfyUI-Lora-Manager) for the metadata, preview, and model-library APIs with which LoraX interoperates, and for helping establish the visual LoRA-management patterns LoraX develops further.
- [llama.cpp](https://github.com/ggml-org/llama.cpp), [Ollama](https://github.com/ollama/ollama), and the prompting guidance published across supported model ecosystems, which informed Unified Autoprompter X's local and provider-backed prompt workflow.
- The original Anything Swap Bridge implementation and `AnythingCropForSwap` / `AnythingStitch` contract, which WorkflowX preserves while extending the workflow with model-agnostic editing, stronger geometry and mask handling, and native ComfyUI SAM3 support.
- [ComfyUI NanoBanana Full API](https://github.com/haroonaslam/ComfyUI_NanoBanana_Full_API) for the original NanoBanana node that WorkflowX updates while preserving workflow compatibility.
- The bundled AFJ project for its visual JSON prompting foundation, and GemMobi for the canonical model contracts used by the Kie and Atlas image API nodes.

Some WorkflowX nodes preserve an established workflow contract while expanding, enhancing, or adapting its functionality for different use cases and a more unified experience. Others combine familiar interaction patterns with new implementations or interoperate with adjacent projects. These acknowledgements recognize those foundations; the resulting WorkflowX nodes may differ substantially in interface, scope, and behavior.

## Migration, compatibility, and troubleshooting

- Current workflows should use Config SelectorX. The four earlier configurator nodes remain registered only so old workflows can load; see [legacy migration](docs/LEGACY_MIGRATION.md).
- Example resource names are placeholders. Select local images, checkpoints, LoRAs, masks, audio, and codecs after loading.
- API examples have blank credentials and should not be queued until credentials and provider settings are configured.
- If a node is missing, restart ComfyUI after updating WorkflowX and confirm the node ID appears in `/object_info`.
- If a UI button is missing, hard-refresh the browser so the current frontend extensions load.
- For detailed feature guides, use the [documentation index](docs/README.md).

WorkflowX does not rename active node IDs or rewrite ComfyUI's workflow serialization format.


## AuK audio nodes

The customized AuK suite is included under **WorkflowX → Audio → AuK**, with names ending in **X** and node IDs beginning with `WorkflowXAuK`. It includes loaders, generation/editing, instruction tools, transcription, chained cloning, two speakers, inline edits, and temporary line review. See [the chained-clone guide](auk/docs/CHAINED_CLONE.md) and [BF16 examples](auk/example_workflows). Original AuK node IDs are not registered by WorkflowX, allowing a separate upstream installation without collisions.

Registered AuK nodes: `WorkflowXAuKModelLoader`, `WorkflowXAuKEncoderLoader`, `WorkflowXAuKVAELoader`, `WorkflowXAuKInstructionEncode`, `WorkflowXAuKGenerateEdit`, `WorkflowXAuKInstructionBuilder`, `WorkflowXAuKWhisperTranscribe`, `WorkflowXAuKPromptEnhance`, and `WorkflowXAuKChainedClone`. Two deprecated internal queue targets support the segment editor and are not intended for direct workflow use.

The AuK implementation and bundled tokenizer/configuration assets retain their upstream [license](auk/LICENSE). Existing model files remain in ComfyUI model folders; no extra model copies are required.

## H3 RefMod nodes

The bundled H3 RefMod workflow lives under **WorkflowX → Video → H3 Refmod**. Its registered nodes are `H3RCCreateFromFolder`, `H3RCPrepareThumbnail`, `H3RCCharacterPicker`, `H3RCImageReference`, `H3RCAudioReference`, `H3RCVideoReference`, `H3RCModReferenceToVideo`, and `H3RCInspectText`, and `RefModXAdapter`. See the [H3 RefMod guide](h3_refmod/README.md) and [example workflows](h3_refmod/example_workflows).

### RefModX Adapter

Connect the H3 character picker's **character** output to **RefModX Adapter** under **WorkflowX → Video → H3 Refmod**. The adapter honours the picker's saved profiles, selected sources, order, video reductions and saved-voice choice.

- **Original RefMod:** connect **refmods** to the original **Apply H3 RefMod** node. Reuses the selected encodings without VAE reconstruction; no VAE is required.
- **Video frames:** choose a combined-video mode in the picker, connect the full H3 visual VAE to the adapter, and connect **reference frames** to native **MiniMax H3 Reference to Video → ref_video**. This output is an `IMAGE` frame batch, not a `VIDEO` object. The native node re-encodes it.

Existing character connections and package files remain unchanged. See the [adapter guide](h3_refmod/README.md#refmodx-adapter) for limitations and wiring.
