"""Internal image processors. No imports from other ComfyUI custom-node packs.

Compatibility algorithms adapted from LayerStyle (MIT), WAS Suite (MIT),
Comfyroll and Impact Pack (GPL-3.0); see THIRD_PARTY.md and licenses/.
"""
import math
import time
import numpy as np
import torch
from PIL import Image, ImageEnhance
from .assets import resolve
from .progress import report, prefix

def pil(tensor):
    return Image.fromarray(np.clip(tensor.detach().cpu().numpy() * 255, 0, 255).astype(np.uint8))

def tensor(image):
    return torch.from_numpy(np.array(image).astype(np.float32) / 255)

def resize(images, width, height, method="lanczos"):
    return torch.stack([tensor(pil(i).resize((width, height), getattr(Image.Resampling, method.upper()))) for i in images])

def with_alpha(source, result):
    if source.shape[-1] == 4:
        alpha = torch.nn.functional.interpolate(source[..., 3:4].movedim(-1, 1), size=result.shape[1:3], mode="bilinear", align_corners=False).movedim(1, -1)
        result = torch.cat((result[..., :3], alpha.to(result)), -1)
    return result

def cancelled():
    import comfy.model_management as mm
    mm.throw_exception_if_processing_interrupted()

def run_upscale_model(image, identifier):
    import comfy.utils
    import comfy.model_patcher
    import comfy.model_management as mm
    from spandrel import ModelLoader
    from comfy_extras.nodes_upscale_model import ImageUpscaleWithModel
    path = resolve(identifier, "upscale_models")
    report("Loading upscale model")
    state = comfy.utils.load_torch_file(str(path), safe_load=True)
    if "module.layers.0.residual_group.blocks.0.norm1.weight" in state:
        state = comfy.utils.state_dict_prefix_replace(state, {"module.": ""})
    model = ModelLoader().load_from_state_dict(state).eval()
    if hasattr(comfy.model_patcher, "CoreModelPatcher"):
        model.patcher = comfy.model_patcher.CoreModelPatcher(model.model, load_device=mm.get_torch_device(), offload_device=mm.unet_offload_device())
    try:
        report(f"Upscaling {image.shape[0]} image(s)")
        result = ImageUpscaleWithModel().upscale(model, image[..., :3])[0].cpu()
    finally:
        if hasattr(model,"patcher"):
            mm.unload_model_and_clones(model.patcher)
        model.to("cpu")
    return result


def upscale(image, settings, engine=None):
    h, w = image.shape[1:3]
    factor = settings["rescale_factor"]
    rescale = settings["mode"] == "rescale"
    if rescale:
        width, height = max(1, int(w * factor)), max(1, int(h * factor))
    else:
        m = settings["rounding_modulus"]
        width = math.ceil(settings["resize_width"] / m) * m
        height = max(m, math.ceil(int(settings["resize_width"] * h / w) / m) * m)

    method = settings["resampling_method"]
    strength = settings.get("upscale_strength", 100) / 100
    if strength == 0 and (height, width) == (h, w):
        return image

    if strength > 0:
        if engine:
            from . import sr
            run = {"kandinsky": sr.kandinsky, "seedvr2": sr.seedvr2}[engine]
            result = run(image[..., :3].contiguous(), settings, width, height)
        else:
            result = run_upscale_model(image, settings["model"])
        resize_requested = not (rescale and factor == 1)
        if result.shape[1:3] != (height, width) or (resize_requested and (not engine or settings["supersample"])):
            if settings["supersample"]:
                result = resize(result, width * 8, height * 8, method)
            result = resize(result, width, height, method)
        if strength == 1:
            return with_alpha(image, result)

    source_rgb = image[..., :3]
    baseline = source_rgb if (height, width) == (h, w) else resize(source_rgb, width, height, method)
    mixed = baseline if strength == 0 else baseline.to(result).lerp(result, strength)
    return with_alpha(image, mixed)

def grain(image, s, seed):
    import cv2
    h, w = image.shape[:2]
    rng = torch.Generator(device="cpu").manual_seed(seed)
    t = torch.rand((max(1, int(h // s["grain_scale"])), max(1, int(w // s["grain_scale"])), 3), generator=rng)
    y = t.clone()
    y[..., 0] = .2123*t[..., 0] + .7152*t[..., 1] + .0722*t[..., 2]
    y[..., 1] = -.1146*t[..., 0] - .3854*t[..., 1] + .5*t[..., 2]
    y[..., 2] = .5*t[..., 0] - .4542*t[..., 1] - .0458*t[..., 2]
    for c, k in enumerate((3, 15, 11)):
        y[..., c] = torch.from_numpy(cv2.GaussianBlur(y[..., c].numpy(), (k, k), 0))
    t[..., 0] = y[..., 0] + 1.5748*y[..., 2]
    t[..., 1] = y[..., 0] - .1873*y[..., 1] - .4681*y[..., 2]
    t[..., 2] = y[..., 0] + 1.8556*y[..., 1]
    t = (t - .5) * s["grain_power"]
    t[..., 0] *= 2
    t[..., 2] *= 3
    t += 1
    t = t*s["grain_sat"] + t[..., 1:2]*(1-s["grain_sat"])
    t = torch.nn.functional.interpolate(t[None].movedim(-1, 1), size=(h, w), mode="bilinear").movedim(1, -1)[0]
    return pil((1 - (1-image)*t).clamp(0, 1))

def realism(image, name, s):
    results = []
    base_seed = int(time.time()) if s.get("seed_mode") == "time" else s.get("seed", 0)
    for index, frame in enumerate(image[..., :3]):
        cancelled()
        out = pil(frame)
        if name == "brightness":
            for key, cls in (("brightness", ImageEnhance.Brightness), ("contrast", ImageEnhance.Contrast), ("saturation", ImageEnhance.Color)):
                if s[key] != 1:
                    out = cls(out).enhance(s[key])
        elif name == "grain":
            out = grain(tensor(out), s, base_seed + index)
        elif name == "hsv":
            channels = list(out.convert("HSV").split())
            for c, key in enumerate(("H", "S", "V")):
                a = np.array(channels[c]).astype(np.int32) + s[key]
                channels[c] = Image.fromarray((a % 256 if c == 0 else a.clip(0, 255)).astype(np.uint8))
            out = Image.merge("HSV", channels).convert("RGB")
        elif name == "levels":
            a = np.array(out).astype(np.float64)
            ib, iw = sorted((s["black_point"], s["white_point"]))
            ob, ow = sorted((s["output_black_point"], s["output_white_point"]))
            if ib == iw or ob == ow:
                adjusted = np.full_like(a, 128)
            else:
                adjusted = np.clip(255*(a-ib)/(iw-ib), 0, 255)
                adjusted = 255 * (adjusted/255)**(1/s["gray_point"])
                adjusted = np.clip(adjusted/255*(ow-ob)+ob, 0, 255)
            if s["channel"] != "RGB":
                c = {"red": 0, "green": 1, "blue": 2}[s["channel"]]
                a[..., c] = adjusted[..., c]
            else:
                a = adjusted
            out = Image.fromarray(a.astype(np.uint8))
        elif name == "sharpen":
            from scipy.signal import convolve2d
            a = np.array(out).astype(np.float32)/255
            k = s["kernel_size"]
            a = np.pad(a, ((k, k), (k, k), (0, 0)), mode="edge")
            kernel = np.ones((k, k), np.float32)/(k*k)
            for c in range(3):
                for _ in range(s["iterations"]):
                    cancelled()
                    a[..., c] *= convolve2d(a[..., c]/(convolve2d(a[..., c], kernel, mode="same")+1e-6), kernel, mode="same")
            out = Image.fromarray((a[k:-k, k:-k].clip(0, 1)*255).astype(np.uint8))
        results.append(tensor(out))
    return with_alpha(image, torch.stack(results))

def dilate(mask, amount):
    import cv2
    if not amount:
        return mask
    kernel = np.ones((abs(amount), abs(amount)), np.uint8)
    return (cv2.dilate if amount > 0 else cv2.erode)(mask, kernel, iterations=1)

def blur(mask, radius):
    from torchvision.transforms.functional import gaussian_blur
    k = radius*2+1
    shortest = min(mask.shape[-2:])
    if shortest <= k:
        k = int(shortest/2)
        if k % 2 == 0:
            k += 1
    return gaussian_blur(mask[None], k, 10)[0] if radius > 0 and k >= 3 else mask


def sam3_constraint(raw,proposal,bbox,kind,height,width):
    raw=np.asarray(raw,dtype=np.float32);proposal=np.asarray(proposal,dtype=np.float32)
    if kind=="detector_mask":return raw*proposal
    if kind=="bounding_box":
        result=np.zeros_like(raw);x1,y1,x2,y2=[int(v) for v in bbox]
        result[max(0,y1):min(height,y2),max(0,x1):min(width,x2)]=raw[max(0,y1):min(height,y2),max(0,x1):min(width,x2)]
        return result
    return raw

def crop_region(width, height, box, factor):
    def axis(limit, start, end):
        size = (end-start)*factor
        left = int((start+end-size)/2)
        left = max(0, min(left, limit-size))
        return int(left), int(min(limit, left+size))
    x1, x2 = axis(width, box[0], box[2])
    y1, y2 = axis(height, box[1], box[3])
    return x1, y1, x2, y2

def detections(image, settings):
    from ultralytics import YOLO
    model = YOLO(str(resolve(settings["detector"], "ultralytics")))
    try:
        prediction = model(
            pil(image), conf=settings["bbox_threshold"], device="cpu", verbose=False,
            retina_masks=settings.get("retina_masks", False),
        )[0]
        h, w = image.shape[:2]
        regions = []
        classes=prediction.boxes.cls.detach().cpu().numpy().astype(int) if prediction.boxes is not None else np.zeros(0,dtype=int)
        wanted=set(settings.get("class_ids") or [])
        names=getattr(prediction,"names",{}) or getattr(model,"names",{}) or {}
        if isinstance(names,(list,tuple)): names={index:label for index,label in enumerate(names)}
        if wanted:
            missing=[(cid,label) for cid,label in zip(settings.get("class_ids",[]),settings.get("class_labels",[])) if cid not in names or str(names[cid]).lower()!=str(label).lower()]
            if missing: raise ValueError(f"Detector class mapping changed or is incompatible: {missing}. Re-select the detector/class in the gear panel.")
        for idx, bbox in enumerate(prediction.boxes.xyxy.cpu().numpy()):
            if wanted and (idx>=len(classes) or int(classes[idx]) not in wanted): continue
            x1, y1, x2, y2 = map(int, bbox)
            if x2-x1 <= settings["drop_size"] or y2-y1 <= settings["drop_size"]:
                continue
            mask = np.zeros((h, w), np.float32)
            if prediction.masks is not None and settings.get("detector_proposal","native")=="native":
                raw = prediction.masks.data[idx].cpu()[None, None].float()
                mask = torch.nn.functional.interpolate(raw, size=(h, w), mode="nearest")[0, 0].numpy()
            else:
                mask[max(0,y1):min(h,y2+1), max(0,x1):min(w,x2+1)] = 1
            mask = dilate(mask, settings["bbox_dilation"])
            regions.append((bbox, crop_region(w, h, bbox, settings["bbox_crop_factor"]), mask))
        return regions
    finally:
        model.to("cpu")


def reused_mask_regions(mask, settings):
    """Recover independent detail regions from a previously composited full-frame mask."""
    import cv2
    value=np.asarray(mask,dtype=np.float32)
    binary=(value>1e-3).astype(np.uint8)
    count,labels,stats,_=cv2.connectedComponentsWithStats(binary,connectivity=8)
    height,width=value.shape;regions=[]
    for component in range(1,count):
        x,y,w,h,area=[int(v) for v in stats[component]]
        if area<=0:continue
        proposal=np.where(labels==component,value,0).astype(np.float32)
        bbox=np.asarray([x,y,x+w,y+h],dtype=np.int32)
        regions.append((bbox,crop_region(width,height,bbox,settings["bbox_crop_factor"]),proposal))
    return regions

def sam_masks(image, regions, settings, shared):
    from .sam_backends import spatial_predictor
    predictor,model=spatial_predictor(shared)
    try:
        predictor.set_image(np.array(pil(image)))
        combined = np.zeros(tuple(image.shape[:2]), np.float32)
        h, w = combined.shape
        hint = settings["sam_detection_hint"]
        for bbox, crop, mask in regions:
            cancelled()
            e = settings["sam_bbox_expansion"]
            x1, y1, x2, y2 = max(0,bbox[0]-e), max(0,bbox[1]-e), min(w,bbox[2]+e), min(h,bbox[3]+e)
            cx, cy = (bbox[0]+bbox[2])/2, (bbox[1]+bbox[3])/2
            dx, dy = (x2-x1)/3, (y2-y1)/3
            choices = {"center-1": [(cx,cy)], "mask-point-bbox": [(cx,cy)],
                "horizontal-2": [(x1+dx,cy),(x1+2*dx,cy)], "vertical-2": [(cx,y1+dy),(cx,y1+2*dy)],
                "rect-4": [(x1+dx,cy),(x1+2*dx,cy),(cx,y1+dy),(cx,y1+2*dy)],
                "diamond-4": [(x1+dx,y1+dy),(x1+2*dx,y1+dy),(x1+dx,y1+2*dy),(x1+2*dx,y1+2*dy)]}
            points = choices.get(hint, [])
            labels = [1]*len(points)
            if hint == "mask-points":
                points = [((b[0]+b[2])/2,(b[1]+b[3])/2) for b, _, _ in regions]
                labels = [0 if settings["sam_mask_hint_use_negative"] == "Small" and b[2]-b[0] < 10 else 1 for b,_,_ in regions]
            elif hint == "mask-area":
                a,b,c,d = crop
                for py in range(b,d,max(3,(d-b)//20)):
                    for px in range(a,c,max(3,(c-a)//20)):
                        foreground = mask[py,px] > settings["sam_mask_hint_threshold"]
                        if foreground or settings["sam_mask_hint_use_negative"] == "Small":
                            points.append((px,py)); labels.append(int(foreground))
            if settings["sam_mask_hint_use_negative"] == "Outter":
                a,b,c,d = crop
                for py in range(10,h-10,max(1,h//20)):
                    for px in range(10,w-10,max(1,w//20)):
                        if not (a <= px <= c and b <= py <= d):
                            points.append((px,py)); labels.append(0)
            masks, scores, _ = predictor.predict(point_coords=np.asarray(points) if points else None,
                point_labels=np.asarray(labels) if labels else None,
                box=None if hint == "mask-points" else np.asarray([x1,y1,x2,y2]), multimask_output=True)
            selected = masks[scores >= settings["sam_threshold"]]
            if not len(selected):
                selected = masks[[int(np.argmax(scores))]]
            combined = np.maximum(combined, np.any(selected,axis=0).astype(np.float32))
            if hint == "mask-points":
                break
        return dilate(combined, settings["sam_dilation"])
    finally:
        model.to("cpu")

def decoded_rgb(decoded):
    """Normalize image channels, including single-frame video VAE output."""
    # ComfyUI's 3D VAEs (including WanVAE) decode pixels as BTHWC. DetailerX
    # processes one image crop at a time, so a singleton temporal dimension is
    # equivalent to the BHWC output returned by a 2D image VAE.
    if isinstance(decoded, torch.Tensor) and decoded.ndim == 5 and decoded.shape[1] == 1:
        decoded = decoded[:, 0]
    if not isinstance(decoded, torch.Tensor) or decoded.ndim != 4 or decoded.shape[-1] not in (3, 4) or min(decoded.shape[:3]) < 1:
        shape = tuple(decoded.shape) if isinstance(decoded, torch.Tensor) else type(decoded).__name__
        raise ValueError(
            "VAE must decode a nonempty BHWC RGB or RGBA image, or a single-frame "
            f"BTHWC image; got {shape}. Check the connected VAE and model"
        )
    return decoded[..., :3]


def guided_conditioning(positive, s):
    mode = s.get("guidance_mode", "incoming")
    if mode == "incoming":
        return positive
    value = s["guidance"] if mode == "set" else None
    return [[embedding, {**metadata, "guidance": value}] for embedding, metadata in positive]


def crop_sigmas(model, s, latent):
    import comfy.samplers
    steps = math.floor(s["steps"] / s["denoise"])
    discard = s["sampler_name"] in ("dpm_2", "dpm_2_ancestral", "uni_pc", "uni_pc_bh2")
    count = steps + int(discard)
    scheduler = s["scheduler"]
    if scheduler == "flux2":
        # Flux2's f16 VAE has one image token per encoded spatial position.
        from comfy_extras.nodes_flux import get_schedule
        total = get_schedule(count, math.prod(latent["samples"].shape[-2:]))
    elif scheduler == "krea2":
        # Krea uses f8 latents packed into 2x2 patches; no second model shift.
        tokens = math.prod(latent["samples"].shape[-2:]) / 4
        mu = 0.5 + (tokens - 256) * (1.15 - 0.5) / (6400 - 256)
        t = torch.linspace(1, 0, count + 1)
        exponent = math.exp(mu)
        total = exponent * t / (1 + (exponent - 1) * t)
    else:
        total = comfy.samplers.calculate_sigmas(model.get_model_object("model_sampling"), scheduler, count)
    if discard:
        total = torch.cat((total[:-2], total[-1:]))
    return total, total[steps-s["steps"]:]


def sample_crop(model, seed, s, positive, negative, latent):
    """Impact-compatible truncated schedule and final denoised prediction."""
    import comfy.sample
    import comfy.samplers
    import comfy.model_management as mm
    import comfy.utils
    import latent_preview
    sampler_name=s["sampler_name"]
    total,sigmas=crop_sigmas(model,s,latent)
    positive=guided_conditioning(positive,s)
    negative=guided_conditioning(negative,s)
    sampler=comfy.samplers.sampler_object(sampler_name)
    if sampler_name in ("dpmpp_sde","dpmpp_sde_gpu","dpmpp_2m_sde","dpmpp_2m_sde_gpu","dpmpp_2m_sde_heun","dpmpp_2m_sde_heun_gpu","dpmpp_3m_sde","dpmpp_3m_sde_gpu"):
        from comfy.k_diffusion import sampling
        function=sampler.sampler_function
        def wrapped(model_,x,sigmas_,**kwargs):
            kwargs.setdefault("noise_sampler",sampling.BrownianTreeNoiseSampler(x,total[total>0].min(),total.max(),seed=seed,cpu="gpu" not in sampler_name))
            return function(model_,x,sigmas_,**kwargs)
        sampler=comfy.samplers.KSAMPLER(wrapped,extra_options=dict(sampler.extra_options),inpaint_options=dict(sampler.inpaint_options))
    samples=comfy.sample.fix_empty_latent_channels(model,latent["samples"])
    noise=comfy.sample.prepare_noise(samples,seed,latent.get("batch_index"))
    x0={}
    preview_callback=latent_preview.prepare_callback(model,len(sigmas)-1,x0)
    def callback(step, denoised, x, total_steps):
        preview_callback(step,denoised,x,total_steps)
        # Five checkpoints per crop/cycle, not a terminal line for every step.
        if step==0 or (step+1)%max(1,total_steps//5)==0 or step+1==total_steps:
            report(f"Sampling step {step+1}/{total_steps}")
    device=mm.get_torch_device()
    mask=latent.get("noise_mask")
    result=comfy.sample.sample_custom(model,noise.to(device),s["cfg"],sampler,sigmas,positive,negative,samples.to(device),
        noise_mask=mask.to(device) if mask is not None else None,callback=callback,
        disable_pbar=not comfy.utils.PROGRESS_BAR_ENABLED,seed=seed)
    output=dict(latent)
    output["samples"]=model.model.process_latent_out(x0["x0"].cpu()) if "x0" in x0 else result.to(mm.intermediate_device())
    return output

def crop_conditioning(conditioning, height, width, crop):
    result=[]
    x1,y1,x2,y2=crop
    for embedding,metadata in conditioning:
        values=dict(metadata)
        if "mask" in values:
            mask=values["mask"]
            if mask.ndim==2:mask=mask[None]
            mask=torch.nn.functional.interpolate(mask[:,None],size=(height,width),mode="bilinear",align_corners=False)[:,0]
            values["mask"]=mask[:,y1:y2,x1:x2]
        result.append([embedding,values])
    return result


def _encoded_prompt(clip, text, label):
    import nodes
    report(f"Encoding {label} prompt")
    return nodes.CLIPTextEncode().encode(clip, text)[0]


def _incoming_guidance(conditioning, incoming, guidance_mode):
    if guidance_mode != "incoming":
        return conditioning
    guidance_values = {metadata.get("guidance") for _, metadata in incoming if "guidance" in metadata}
    if len(guidance_values) != 1:
        return conditioning
    value = next(iter(guidance_values))
    return [[embedding, {**metadata, "guidance": value}] for embedding, metadata in conditioning]


def _concat_conditioning(parts):
    import nodes
    available=[part for part in parts if part is not None]
    if not available:
        return []
    result=available[0]
    for part in available[1:]:
        result=nodes.ConditioningConcat().concat(result,part)[0]
    return result


def _global_prompt_text(global_prompts, polarity):
    """Return saved global text only while the node-wide prompt control is enabled."""
    if not isinstance(global_prompts, dict) or not global_prompts.get("enabled", True):
        return ""
    return global_prompts.get(polarity, "")


def prompt_conditioning(incoming, text, mode, clip, guidance_mode="incoming", label="detail", encode_blank=False,
                        global_text="", global_cache=None, polarity="positive"):
    """Compose incoming, cached global, and local prompt conditioning in strict order."""
    cache={} if global_cache is None else global_cache
    global_raw=None
    if isinstance(global_text,str) and global_text.strip():
        key=(polarity,global_text)
        if key not in cache:
            cache[key]=_encoded_prompt(clip,global_text,f"global {polarity}")
        global_raw=cache[key]
    global_encoded=_incoming_guidance(global_raw,incoming,guidance_mode) if global_raw is not None else None

    local_encoded=None
    needs_local=mode!="incoming" and (bool(text) or (mode=="replace" and encode_blank))
    if needs_local:
        local_encoded=_incoming_guidance(_encoded_prompt(clip,text,label),incoming,guidance_mode)

    if mode=="incoming":
        return _concat_conditioning([incoming,global_encoded]) if global_encoded is not None else incoming
    if mode=="concat":
        if global_encoded is None and local_encoded is None:
            return incoming
        return _concat_conditioning([incoming,global_encoded,local_encoded])
    if local_encoded is None:
        # Legacy positive Replace behavior: a blank local prompt retains the
        # incoming conditioning, with any global prompt appended after it.
        return _concat_conditioning([incoming,global_encoded]) if global_encoded is not None else incoming
    return _concat_conditioning([global_encoded,local_encoded]) if global_encoded is not None else local_encoded


def transfer_detail(original, refined, radius, protection):
    """Transfer the high-frequency change before feathering, in source pixels."""
    import cv2

    source = original.detach().float().numpy()
    target = refined.detach().float().numpy()
    delta = target - source
    delta -= cv2.GaussianBlur(delta, (0, 0), radius)
    if protection:
        # Guard both positions of a displaced edge. A 20% luminance step
        # gets full protection, while low-contrast texture passes through.
        def edges(rgb):
            gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
            dx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, scale=0.25)
            dy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, scale=0.25)
            return cv2.magnitude(dx, dy)

        contrast = np.maximum(edges(source), edges(target))
        guard = np.clip((contrast - 0.04) / 0.16, 0, 1)
        guard = cv2.dilate(guard, np.ones((3, 3), np.uint8))
        guard = cv2.GaussianBlur(guard, (0, 0), 1)
        delta *= 1 - guard[..., None] * (protection / 100)
    return (original + torch.from_numpy(delta)).clamp(0, 1)


def _sample_pixels(pixels, noise_mask, s, model, vae, pos, neg, seed, context):
    import nodes
    import comfy.model_management as mm
    if s.get("inpaint_model") and noise_mask is not None:
        pos,neg,latent = nodes.InpaintModelConditioning().encode(pos,neg,pixels,vae,noise_mask,noise_mask=True)
    else:
        latent = (nodes.VAEEncodeTiled().encode(vae,pixels,512)[0] if s["tiled_encode"] else nodes.VAEEncode().encode(vae,pixels)[0])
        if noise_mask is not None:
            latent["noise_mask"] = noise_mask
    for cycle in range(s["cycle"]):
        cancelled()
        prefix(f"{context} · pass {cycle+1}/{s['cycle']}")
        report(f"Sampling · {s['steps']} steps · CFG {s['cfg']:g} · denoise {s['denoise']:g}")
        latent = sample_crop(model,seed+cycle,s,pos,neg,latent)
    report("VAE decoding" + (" (tiled)" if s["tiled_decode"] else ""))
    if s["tiled_decode"]:
        decoded=nodes.VAEDecodeTiled().decode(vae,latent,512)[0]
    else:
        try:
            decoded=vae.decode(latent["samples"])
        except mm.OOM_EXCEPTION:
            report("VAE memory limit — retrying tiled decode")
            decoded=vae.decode_tiled(latent["samples"],tile_x=64,tile_y=64)
    rgb=decoded_rgb(decoded)
    if rgb.shape[0] != 1:
        raise ValueError("VAE decoded an unexpected batch size for a single image")
    return rgb


def _denoise_frames(image, s, model, vae, positive, negative, reused):
    from .regions import frame_mask, load_region_detector, region_detector
    region = s["apply_to"]
    whole = region == "Whole image"
    debug = dict(detector=[], refined=[], blend=[], region_counts=[], processed_counts=[], messages=[],
                 skipped=[], classes=[region], detector_model="" if whole else region_detector(region),
                 backend="unmasked" if whole else "reused-mask" if reused is not None else "segmentation")
    if not whole and reused is None:
        cancelled()
        detector, class_id, _ = load_region_detector(region)
    height, width = image.shape[1:3]
    stride = int(getattr(vae, "spacial_compression_encode", lambda: 8)())
    pad = (0, -width % stride, 0, -height % stride)
    strength = s["detail_strength" if s["detail_only"] else "blend_strength"] / 100
    result = image.clone()
    for index, frame in enumerate(image[..., :3]):
        cancelled()
        context = f"Image {index+1}/{len(image)}"
        prefix(context)
        if whole or reused is not None:
            mask = torch.ones((height, width)) if whole else reused[index]
            bitmap = (mask * 255).round().to(torch.uint8)
            debug["detector"].append(bitmap)
            debug["refined"].append(bitmap)
            debug["region_counts"].append(int(mask.any()))
        else:
            report(f"Finding {region}")
            found = frame_mask(detector, frame, class_id, region, diagnostics=debug, **s["region_masks"][region])
            if found is None:
                mask = torch.zeros((height, width))
                zero = mask.to(torch.uint8)
                debug["detector"].append(zero)
                debug["refined"].append(zero)
                debug["region_counts"].append(0)
            else:
                mask = found[..., 0]
        debug["blend"].append(debug["refined"][-1] if whole or reused is not None else (mask * 255).round().to(torch.uint8))
        if not mask.any():
            reason = f"skipped {region} (no detection or empty mask)"
            report(reason)
            message = f"{context}: {reason}"
            debug["skipped"].append(message)
            debug["messages"].append(message)
            debug["processed_counts"].append(0)
            continue

        # Pad only the bottom and right so VAE alignment never crops or shifts the frame.
        pixels = frame[None]
        if any(pad):
            pixels = torch.nn.functional.pad(pixels.movedim(-1, 1), pad, mode="replicate").movedim(1, -1)
        noise = None
        if not whole and s["noise_mask"]:
            raw = debug["refined"][-1].float() / 255
            noise = blur(raw, s["noise_mask_feather"])[None]
            if any(pad):
                noise = torch.nn.functional.pad(noise, pad, mode="replicate")
        cancelled()
        report(f"VAE encoding {width} x {height}" + (" (tiled)" if s["tiled_encode"] else ""))
        rgb = _sample_pixels(pixels, noise, s, model, vae, positive, negative, s["seed"] + index, context)
        refined = rgb[0, :height, :width].to(frame)
        if s["detail_only"]:
            refined = transfer_detail(frame, refined, s["detail_radius"], s["edge_protection"])
        result[index, ..., :3] = frame.lerp(refined, mask[..., None].to(frame) * strength)
        debug["messages"].append(f"{region} denoised")
        debug["processed_counts"].append(1)
    for key in ("detector", "refined", "blend"):
        debug[key] = torch.stack(debug[key])
    return result, debug


def detail(image, s, shared, model, clip, vae, positive, negative, return_debug=False, reuse_mask=None,
           global_prompts=None, global_cache=None):
    height,width=image.shape[1:3]
    def blank_debug(reason):
        zero=torch.zeros((image.shape[0],height,width),dtype=torch.float32)
        return dict(detector=zero.clone(),refined=zero.clone(),blend=zero.clone(),
                    region_counts=[0]*image.shape[0],processed_counts=[0]*image.shape[0],
                    messages=[reason]*image.shape[0],backend=shared.get("backend","disabled") if shared.get("enabled") else "detector-only",
                    detector_model=s.get("detector",""),classes=list(s.get("class_labels") or s.get("class_ids") or []))
    if s["denoise"] == 0:
        report("Denoise is zero — passing through input")
        return (image,blank_debug("Denoise is zero")) if return_debug else image
    global_prompts=global_prompts or {}
    positive = prompt_conditioning(positive, s.get("prompt", ""), s.get("prompt_mode", "incoming"), clip,
                                   s.get("guidance_mode", "incoming"), "detail", False,
                                   _global_prompt_text(global_prompts, "positive"), global_cache, "positive")
    negative = prompt_conditioning(negative, s.get("negative_prompt", ""),
                                   s.get("negative_prompt_mode", "incoming"), clip,
                                   s.get("guidance_mode", "incoming"), "negative detail", True,
                                   _global_prompt_text(global_prompts, "negative"), global_cache, "negative")
    if s.get("apply_to") != "Whole image" and s["noise_mask"] and s["noise_mask_feather"] and "denoise_mask_function" not in model.model_options:
        from comfy_extras.nodes_differential_diffusion import DifferentialDiffusion
        model = DifferentialDiffusion.execute(model)[0]
    reused_masks=None
    if reuse_mask is not None:
        reused_masks=reuse_mask.detach().cpu().float()
        if reuse_mask.dtype == torch.uint8 or reused_masks.max()>1:reused_masks=reused_masks/255
        if tuple(reused_masks.shape)!=tuple(image.shape[:3]):
            reused_masks=torch.nn.functional.interpolate(reused_masks[:,None],size=image.shape[1:3],mode="bilinear",align_corners=False)[:,0]
        if reused_masks.shape[0]!=image.shape[0]:
            raise ValueError("Previous mask batch does not match the retained output batch")
    if "apply_to" in s:
        result, debug = _denoise_frames(image, s, model, vae, positive, negative, reused_masks)
        return (result, debug) if return_debug else result
    detail_only = s.get("detail_only", False)
    blend_strength = (s["detail_strength"] if detail_only else s.get("blend_strength", 100)) / 100
    outputs = []
    detector_masks=[];refined_masks=[];blend_masks=[];region_counts=[];processed_counts=[];messages=[]
    for batch_index, frame in enumerate(image[..., :3]):
        cancelled()
        prefix(f"Image {batch_index+1}/{image.shape[0]}")
        reuse=reused_masks is not None
        sam3=not reuse and shared.get("enabled") and shared.get("backend")=="sam3.1"
        report("Reusing previous final blend mask" if reuse else ("Detecting regions" if not (sam3 and s.get("sam3_mode")=="concept_only") else f"SAM3 text detection · {s.get('mask_concept','')}"))
        regions = reused_mask_regions(reused_masks[batch_index].numpy(),s) if reuse else ([] if sam3 and s.get("sam3_mode")=="concept_only" else detections(frame, s))
        detector_full=np.zeros((height,width),np.float32)
        for _,_,proposal in regions:detector_full=np.maximum(detector_full,np.asarray(proposal,dtype=np.float32))
        sam_per_region=None
        if sam3:
            from .sam_backends import sam3 as run_sam3
            regions,sam_per_region=run_sam3(frame,regions,s,shared)
        if not regions:
            report("No detections — passing through input")
            zero=torch.zeros((height,width),dtype=torch.float32)
            outputs.append(frame.clone());detector_masks.append(torch.from_numpy(detector_full));refined_masks.append(zero.clone());blend_masks.append(zero.clone())
            region_counts.append(0);processed_counts.append(0);messages.append("No detections");continue
        sam_detail=f"Building {shared.get('backend','sam1')} masks · {shared.get('source','global')}"
        if sam3:sam_detail+=f" · {s.get('sam3_mode','refine_detector')} · {s.get('sam3_constraint','bounding_box')}"
        mask_detail="Reusing previous final blend mask" if reuse else (sam_detail if shared["enabled"] else "Using detector masks")
        report(f"Found {len(regions)} region(s) · {mask_detail}")
        if shared["enabled"] and not sam3 and not reuse:
            if shared.get("backend","sam1")=="sam1":
                legacy=sam_masks(frame,regions,s,shared);sam_per_region=[legacy]*len(regions)
            else:
                from .sam_backends import spatial_masks
                sam_per_region=spatial_masks(frame,regions,s,shared)
        output = frame.clone()
        refined_full=np.zeros((height,width),np.float32);blend_full=torch.zeros((height,width),dtype=torch.float32);processed=0
        for region_index, (bbox, crop_bounds, proposal) in enumerate(regions):
            cancelled()
            prefix(f"Image {batch_index+1}/{image.shape[0]} · region {region_index+1}/{len(regions)}")
            proposal=np.asarray(proposal,dtype=np.float32)
            raw=np.asarray(sam_per_region[region_index],dtype=np.float32) if sam_per_region is not None and region_index < len(sam_per_region) else proposal
            refined_full=np.maximum(refined_full,raw)
            mask=raw
            if sam_per_region is not None and not (sam3 and s.get("sam3_mode")=="concept_only"):
                if sam3:
                    constraint="bounding_box" if s.get("sam3_mode")=="bbox_controlled" else s.get("sam3_constraint","bounding_box")
                    mask=sam3_constraint(raw,proposal,bbox,constraint,height,width)
                    if constraint=="none":
                        ys,xs=np.where(raw>.5)
                        if len(xs):
                            bbox=np.asarray([xs.min(),ys.min(),xs.max()+1,ys.max()+1],dtype=np.int32)
                            crop_bounds=crop_region(width,height,bbox,s["bbox_crop_factor"])
                else:mask=proposal*raw
            x1,y1,x2,y2=crop_bounds
            mask=np.asarray(mask,dtype=np.float32)
            mask = torch.from_numpy(mask[y1:y2,x1:x2].copy())
            if not torch.any(mask):
                report("Empty mask — skipped")
                continue
            bh, bw = bbox[3]-bbox[1], bbox[2]-bbox[0]
            if not s["force_inpaint"] and bh >= s["guide_size"] and bw >= s["guide_size"]:
                report("Region already meets guide size — skipped")
                continue
            crop = output[None,y1:y2,x1:x2].clone()
            h,w = crop.shape[1:3]
            scale = s["guide_size"]/min(bw,bh) if s["guide_size_for"] else s["guide_size"]/min(w,h)
            nw,nh = int(w*scale),int(h*scale)
            if max(nw,nh)>s["max_size"]:
                scale *= s["max_size"]/max(nw,nh)
                nw,nh = int(w*scale),int(h*scale)
            if scale <= 1 or min(nw,nh) == 0:
                if not s["force_inpaint"]:
                    continue
                nw,nh=w,h
            pixels = resize(crop,nw,nh)
            report(f"VAE encoding crop {nw}×{nh}" + (" (tiled)" if s["tiled_encode"] else ""))
            noise_mask = blur(mask,s["noise_mask_feather"])[None] if s["noise_mask"] else None
            pos=crop_conditioning(positive,*frame.shape[:2],(x1,y1,x2,y2))
            neg=crop_conditioning(negative,*frame.shape[:2],(x1,y1,x2,y2))
            context = f"Image {batch_index+1}/{image.shape[0]} - region {region_index+1}/{len(regions)}"
            rgb = _sample_pixels(pixels, noise_mask, s, model, vae, pos, neg,
                                 s["seed"] + batch_index + region_index, context)
            refined=resize(rgb.cpu(),w,h)[0]
            if detail_only:
                refined = transfer_detail(crop[0], refined, s["detail_radius"], s["edge_protection"])
            report("Blending refined region into image")
            # A reused blend mask already contains the original feathering.
            blend=(mask if reuse else blur(mask,s["feather"]))[...,None]
            output[y1:y2,x1:x2] = output[y1:y2,x1:x2]*(1-blend)+refined*blend
            current=blend[...,0].clamp(0,1);prior=blend_full[y1:y2,x1:x2]
            blend_full[y1:y2,x1:x2]=1-(1-prior)*(1-current);processed+=1
        # Apply strength once per processor so overlapping detections cannot
        # compound it. Keep the feathered mask reusable at any later strength.
        if blend_strength == 0:
            output = frame
        elif blend_strength < 1:
            output = torch.lerp(frame, output, blend_strength)
        outputs.append(output)
        detector_masks.append(torch.from_numpy(detector_full));refined_masks.append(torch.from_numpy(refined_full));blend_masks.append(blend_full)
        region_counts.append(len(regions));processed_counts.append(processed);messages.append(f"{len(regions)} region(s), {processed} processed")
    result=with_alpha(image,torch.stack(outputs))
    if not return_debug:return result
    debug=dict(detector=torch.stack(detector_masks).clamp(0,1),refined=torch.stack(refined_masks).clamp(0,1),blend=torch.stack(blend_masks).clamp(0,1),
               region_counts=region_counts,processed_counts=processed_counts,messages=messages,
               backend="reused-mask" if reused_masks is not None else (shared.get("backend","disabled") if shared.get("enabled") else "detector-only"),
               detector_model=s.get("detector",""),classes=list(s.get("class_labels") or s.get("class_ids") or []))
    return result,debug

def dlss(image, settings):
    report(f"Preparing DLSS5 runtime · {settings['upscaling_mode']} selected · {image.shape[0]} image(s)")
    from .vendor.dlss import nodes as engine
    from .assets import ASSETS
    params=engine._build_params(dict(settings,runtime_dir=str(ASSETS/"dlss5")))
    params,_=engine._resolve_auto_scale(params,image.shape[2],image.shape[1])
    native_1x=abs(float(params["scale"])-1.0)<1e-6
    path=("1x DLAA reconstruction → Neural Rendering" if native_1x and params.get("enable_dlaa_reconstruction",True)
          else "1x native Neural Rendering · DLAA bypassed" if native_1x
          else f"{settings['upscaling_mode']} carrier → Neural Rendering")
    backend=engine._pick_backend(settings["backend"])
    module=engine._load_backend(backend)
    try:
        report(f"Rendering with DLSS5 · {path} · {backend}")
        result=engine._run_frames(image[...,:3],params,backend)[0]
        cancelled()
        return with_alpha(image,result)
    finally:
        if hasattr(module,"shutdown"):
            module.shutdown()
