"""Private still-image adapters. No custom-node imports or registrations."""
import json

from . import sr_assets as weights
from .progress import report


def native_scale(w, h, width, height):
    return next((scale for scale in (1, 2) if width <= w * scale and height <= h * scale), 4)


def kandinsky(images, settings, width, height):
    import torch
    from comfy import model_management as mm, model_patcher
    from diffusers import AutoencoderKL
    from diffusers.models.attention_dispatch import attention_backend
    from .vendor.kandinsky.pipeline import KandinskyImageSRPipeline, KandinskyImageSRBakedTransformer3DModel
    from .vendor.kandinsky.attention import AttentionBackend, configure_attention

    device = mm.get_torch_device()
    if device.type != "cuda" or not torch.cuda.is_bf16_supported(including_emulation=False):
        raise ValueError("Kandinsky ImageSR requires a CUDA GPU with native BF16 support.")
    scale = native_scale(images.shape[2], images.shape[1], width, height)
    report(f"Preparing Kandinsky ImageSR · {scale}×")
    root = weights.ensure_kandinsky()
    # Construct directly so Diffusers never resolves a global kandinsky_image_sr module.
    config = json.loads((root / "model_index.json").read_text())
    with torch.inference_mode(False), torch.no_grad():
        transformer = KandinskyImageSRBakedTransformer3DModel.from_pretrained(
            str(root / "transformer"), torch_dtype=torch.bfloat16, local_files_only=True)
        vae = AutoencoderKL.from_pretrained(str(root / "vae"), torch_dtype=torch.bfloat16, local_files_only=True)
        pipe = KandinskyImageSRPipeline(transformer, vae, **{
            k: config[k] for k in ("upscale_factors", "one_step_t_by_factor", "tile_size", "overlap",
                                   "text_sequence_length", "scale_factor") if k in config})
        with attention_backend():
            configure_attention(transformer, AttentionBackend.NATIVE, device)
        module = torch.nn.ModuleDict({"transformer": transformer, "vae": vae})
        patcher = model_patcher.ModelPatcher(module, load_device=device, offload_device=torch.device("cpu"))
        pixels = images.shape[1] * images.shape[2] * scale**2
        mm.load_models_gpu([patcher], memory_required=(4 << 30) + 32 * pixels, force_full_load=True)
        results = []
        for i, item in enumerate(images):
            weights.check()
            report(f"Kandinsky {scale}× · image {i+1}/{len(images)}")
            out = pipe(item.movedim(-1, 0), upscale_factor=scale, creativity=settings["creativity"], output_type="pt")
            results.append(out.images.movedim(1, -1).cpu())
        return torch.cat(results)


def seedvr2(images, settings, width, height):
    import torch
    from comfy import model_management as mm
    model = settings["seedvr_model"]
    report(f"Preparing SeedVR2 · {model}")
    weights.ensure_seed(model)
    weights.ensure_seed(weights.DEFAULT_VAE)
    from .vendor.seedvr2.src.core.still import execute
    device = mm.get_torch_device()
    if device.type != "cuda":
        raise ValueError("DetailerX SeedVR2 requires a CUDA GPU.")
    # The engine takes an even shortest edge and preserves aspect ratio.
    h, w = images.shape[1:3]
    longest = min(16384, max(16, max(width, height) + max(width, height) % 2))
    shortest = min(longest, max(16, min(width, height) + min(width, height) % 2))
    if min(w, h) * longest < 16 * max(w, h):
        raise ValueError("SeedVR2 needs at least 16 pixels on the short edge.")
    large = "7b" in model.lower()
    low_memory = mm.get_total_memory(device) < (24 << 30)
    swap = (32 if low_memory else 24) if large else (24 if low_memory else 0)
    mm.free_memory(((16 if large else 10) << 30)
                   + 512 * width * height, device)
    common = dict(device=str(device), offload_device="cpu", node_id="detailer_x", cache_model=False)
    dit = dict(common, model=model, blocks_to_swap=swap, swap_io_components=bool(swap))
    vae = dict(common, model=weights.DEFAULT_VAE, encode_tiled=True, decode_tiled=True, tile_debug="false")
    results = []
    for i, item in enumerate(images):
        weights.check()
        report(f"SeedVR2 · image {i+1}/{len(images)}")
        out = execute(item.unsqueeze(0), dit, vae, seed=settings["seed"] % (2**32),
                      resolution=shortest, max_resolution=longest, batch_size=1, offload_device="cpu",
                      color_correction=settings["color_correction"], input_noise_scale=settings["input_noise_scale"],
                      latent_noise_scale=settings["latent_noise_scale"])
        results.append(out.cpu())
    return torch.cat(results)
