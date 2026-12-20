"""Portable, versioned DetailerX configuration and editor metadata."""
import copy
import json
import math
import re
from .advanced_config import ADVANCED, RESTORATION_PASSES, CHOICES as ADV_CHOICES, RANGES as ADV_RANGES

OUTPUT_DETAILERS = ("face", "breast", "pussy", "hand", "foot")
DETAILERS = (*OUTPUT_DETAILERS, "hair", "anything")
SAMPLING_DETAILERS = (*DETAILERS, "denoiser")
LEGACY_REALISM = ("brightness", "grain", "hsv", "levels", "sharpen")
REALISM = (*LEGACY_REALISM[:-1], *RESTORATION_PASSES, LEGACY_REALISM[-1],
           *(kind for kind in ADVANCED if kind not in RESTORATION_PASSES))
SR = ("kandinsky", "seedvr2")
ORDER = ("upscaler", *SR, *SAMPLING_DETAILERS, *REALISM, "dlss5")
DLSS_MODES = ["1x (DLAA / native)", "1.5x (Quality)", "1.724x (Balanced)", "2x (Performance)", "3x (Ultra Performance)", "1K", "2K", "4K", "8K"]

BASE_DETAILER = dict(enabled=True, guide_size=1024, guide_size_for=False, max_size=1024,
    seed=703203187737355, seed_mode="fixed", steps=15, cfg=2.5,
    sampler_name="dpmpp_2m", scheduler="beta", guidance_mode="incoming", guidance=3.5, denoise=0.5, feather=10, blend_strength=100,
    detail_only=False, detail_strength=60, detail_radius=3, edge_protection=80,
    noise_mask=True, force_inpaint=True, bbox_threshold=0.4, bbox_dilation=10,
    bbox_crop_factor=3.0, detector_proposal="native", sam_detection_hint="center-1", sam_dilation=10,
    sam_threshold=0.85, sam_bbox_expansion=0, sam_mask_hint_threshold=0.7,
    sam_mask_hint_use_negative="False", drop_size=10, prompt="", prompt_mode="replace",
    negative_prompt="", negative_prompt_mode="incoming",
    cycle=1, inpaint_model=False, noise_mask_feather=20, tiled_encode=False, tiled_decode=False,
    sam_strategy="inherit", sam_override=dict(backend="sam1",model="internal:sams/sam_vit_b_01ec64.pth",
        device="Prefer GPU",keep_model_loaded=True), sam3_constraint="bounding_box", catalog_revision=0)

DEFAULTS = {
    "version": 9, "cache_epoch": 0, "ui": {}, "extra_detailers": {}, "passes": {},
    "order": list(ORDER), "visible": {name: name not in ADVANCED and name not in SR and name != "denoiser" for name in ORDER},
    "entry": {"pause": False, "skip": False, "pause_minutes": 5.0, "wait_indefinitely": False},
    "global_seed": {"enabled": False, "mode": "fixed", "seed": 703203187737355},
    "global_prompts": {"enabled": True, "positive": "", "negative": ""},
    "sam": {"backend": "sam1", "model": "internal:sams/sam_vit_b_01ec64.pth", "device": "Prefer GPU", "enabled": True,
            "keep_model_loaded": True},
    "upscaler": dict(enabled=True, model="internal:upscale_models/1x-ITF-SkinDiffDetail-Lite-v1.pth", upscale_strength=100,
        mode="rescale", rescale_factor=1.5, resize_width=1024, resampling_method="bilinear", supersample=False, rounding_modulus=8),
    "brightness": dict(enabled=True, brightness=1.0, contrast=1.0, saturation=1.0),
    "grain": dict(enabled=True, grain_power=0.08, grain_scale=1.0, grain_sat=1.0, seed=0, seed_mode="time"),
    "hsv": dict(enabled=True, H=0, S=-10, V=0),
    "levels": dict(enabled=True, channel="RGB", black_point=0, white_point=249, gray_point=1.0, output_black_point=0, output_white_point=253),
    "sharpen": dict(enabled=True, iterations=1, kernel_size=3),
    "dlss5": dict(enabled=True, upscaling_mode=DLSS_MODES[0], style="default", preset=0, model_preset="Default",
        enable_dlaa_reconstruction=True,
        intensity=1.0, tone=1.0, structure=1.25, skin=-1.0, auto_mask="on", motion="auto",
        scene_change_threshold=0.24, batch_mode="temporal sequence", warmup_frames=0,
        backend="auto", channel_order="auto", hdr="off", global_tone=-1.0, detail=0.3, color=0.3),
}
DEFAULTS.update(copy.deepcopy(ADVANCED))
_sr = dict(enabled=False, upscale_strength=100, mode="rescale", rescale_factor=1.0,
           resize_width=1024, resampling_method="lanczos", supersample=False, rounding_modulus=8)
DEFAULTS["kandinsky"] = dict(_sr, creativity=6)
DEFAULTS["seedvr2"] = dict(_sr, seedvr_model="seedvr2_ema_7b_sharp_fp16.safetensors", seed=42,
                           seed_mode="fixed", color_correction="lab", input_noise_scale=0.0, latent_noise_scale=0.0)
for name, detector, prompt in (
    ("face", "face_yolov8m.pt", "detailed realistic eyes, nose, lips and ears texture, detailed eyebrows and eyelashes"),
    ("breast", "female-breast-v4.7.pt", "detailed areola and nipple texture"),
    ("pussy", "pussyV2.pt", "detailed realistic vagina and labia, anatomically correct pussy"),
    ("hand", "Hands.pt", "detailed hands and fingers, defined natural fingernails"),
    ("foot", "Foot.pt", "detailed realistic feet, toes and toenails"),
):
    DEFAULTS[name] = dict(BASE_DETAILER, detector="internal:ultralytics/bbox/" + detector, prompt=prompt,label=f"{name.title()} detailer",catalog_id=name,
        class_ids=[0], class_labels=[name if name!="pussy" else "pussy"], mask_concept=name, sam3_mode="refine_detector", sam3_threshold=0.5, sam3_refine_iterations=3)
DEFAULTS["hair"] = dict(BASE_DETAILER, enabled=False, detector="internal:ultralytics/segm/hair_yolov8n-seg_60.pt",
    prompt="detailed realistic hair strands, natural hair texture and clean hairline",label="Hair detailer",catalog_id="hair",class_ids=[0], class_labels=["hair"],
    mask_concept="hair", sam3_mode="refine_detector", sam3_threshold=0.5, sam3_refine_iterations=3)
DEFAULTS["anything"] = dict(BASE_DETAILER, enabled=False, detector="", prompt="", prompt_mode="incoming",label="Anything detailer",catalog_id="anything",
    class_ids=[], class_labels=[], mask_concept="", sam3_mode="refine_detector", sam3_threshold=0.5, sam3_refine_iterations=3)
for name, seed, denoise in (("face", 674025021604975, 0.15), ("breast", 1077858824591479, 0.45)):
    DEFAULTS[name].update(seed=seed, denoise=denoise, cfg=2.0, feather=15,
        bbox_threshold=0.5, bbox_dilation=15, bbox_crop_factor=2.5, sam_threshold=0.93)
DEFAULTS["breast"].update(class_ids=[0,1],class_labels=["breast_pair","breast_single"])

MASK_REGIONS = ("Subject", "Skin", "Background")
MASK_DEFAULTS = dict(detector_size=640, confidence=0.25, iou=0.70, grow=0, feather=0)
MASK_LIMITS = dict(detector_size=(32, 2048), confidence=(0, 1), iou=(0, 1), grow=(-100, 100), feather=(0, math.inf))
DENOISER_REGIONS = ("Face", "Subject", "Background")
DEFAULTS["denoiser"] = {
    key: BASE_DETAILER[key] for key in (
        "seed", "seed_mode", "steps", "cfg", "sampler_name", "scheduler", "guidance_mode", "guidance",
        "prompt", "negative_prompt", "negative_prompt_mode", "cycle", "noise_mask", "noise_mask_feather",
        "tiled_encode", "tiled_decode", "blend_strength", "detail_only", "detail_strength", "detail_radius",
        "edge_protection",
    )
}
DEFAULTS["denoiser"].update(enabled=False, denoise=0.10, prompt_mode="incoming", apply_to="Whole image",
                            region_masks={region: MASK_DEFAULTS.copy() for region in DENOISER_REGIONS})
for name in REALISM:
    DEFAULTS[name].update(apply_to="Whole image",
                          region_masks={region: MASK_DEFAULTS.copy() for region in MASK_REGIONS})

CHOICES = {
    "apply_to": ["Whole image", *MASK_REGIONS],
    "guidance_mode": ["incoming", "set", "disabled"],
    "prompt_mode": ["replace", "incoming", "concat"],
    "negative_prompt_mode": ["replace", "incoming", "concat"], "seed_mode": ["fixed", "random"],
    "mode_seed": ["fixed", "random"], "backend_sam": ["sam1", "sam2.1", "sam3.1"],
    "sam3_mode": ["refine_detector", "concept_with_detector", "bbox_controlled", "concept_only"],
    "sam_strategy": ["inherit", "detector_only", "override"],
    "sam3_constraint": ["bounding_box", "detector_mask", "none"],
    "detector_proposal": ["native", "bbox"],
    "color_correction": ["lab", "wavelet", "wavelet_adaptive", "hsv", "adain", "none"],
    "mode": ["rescale", "resize"], "resampling_method": ["nearest", "bilinear", "bicubic", "lanczos"],
    "sam_detection_hint": ["center-1", "horizontal-2", "vertical-2", "rect-4", "diamond-4", "mask-area", "mask-points", "mask-point-bbox", "none"],
    "sam_mask_hint_use_negative": ["False", "Small", "Outter"],
    "device": ["Prefer GPU", "CPU", "AUTO"], "channel": ["RGB", "red", "green", "blue"],
    "upscaling_mode": DLSS_MODES, "style": ["default", "natural", "cinematic"],
    "preset": [0, 1, 2, 3], "model_preset": ["Default", "J", "K", "L", "M"],
    "auto_mask": ["on", "off"], "motion": ["auto", "nvof", "optical_flow", "none"],
    "batch_mode": ["temporal sequence", "still images"], "backend": ["auto", "windows-bridge", "linux-wine"],
    "channel_order": ["auto", "RGBA", "BGRA"], "hdr": ["off", "on"],
}
RANGES = {
    "guidance": (0, 100, 0.1),
    "sam3_threshold": (0, 1, 0.01), "sam3_refine_iterations": (0, 10, 1),
    "pause_minutes": (0.05, 1440, 0.05),
    "guide_size": (64, 16384, 8), "max_size": (64, 16384, 8), "seed": (0, 9007199254740991, 1),
    "steps": (1, 10000, 1), "cfg": (0, 100, 0.1), "denoise": (0, 1, 0.01), "feather": (0, 100, 1), "blend_strength": (0, 100, 1),
    "detail_strength": (0, 100, 1), "detail_radius": (1, 20, 1), "edge_protection": (0, 100, 1),
    "bbox_threshold": (0, 1, 0.01), "bbox_dilation": (-512, 512, 1), "bbox_crop_factor": (1, 10, 0.1),
    "sam_dilation": (-512, 512, 1), "sam_threshold": (0, 1, 0.01), "sam_bbox_expansion": (0, 1000, 1),
    "sam_mask_hint_threshold": (0, 1, 0.01), "drop_size": (1, 16384, 1), "cycle": (1, 10, 1), "noise_mask_feather": (0, 100, 1),
    "creativity": (0, 8, 1), "input_noise_scale": (0, 1, 0.01), "latent_noise_scale": (0, 1, 0.01),
    "upscale_strength": (0, 100, 1), "rescale_factor": (0.01, 16, 0.01), "resize_width": (1, 48000, 1), "rounding_modulus": (8, 1024, 8),
    "brightness": (0, 3, 0.01), "contrast": (0, 3, 0.01), "saturation": (0, 3, 0.01),
    "grain_power": (0, 1, 0.01), "grain_scale": (0.1, 10, 0.1), "grain_sat": (0, 1, 0.01),
    "H": (-255, 255, 1), "S": (-255, 255, 1), "V": (-255, 255, 1),
    "black_point": (0, 255, 1), "white_point": (0, 255, 1), "gray_point": (0.01, 9.99, 0.01),
    "output_black_point": (0, 255, 1), "output_white_point": (0, 255, 1), "iterations": (1, 12, 1), "kernel_size": (1, 16, 1),
    "intensity": (0, 2, 0.05), "tone": (0, 2, 0.05), "structure": (0, 2, 0.05),
    "skin": (-1, 2, 0.05), "global_tone": (-1, 2, 0.05), "detail": (0, 2, 0.05), "color": (0, 1, 0.05),
    "scene_change_threshold": (0.01, 1, 0.01), "warmup_frames": (0, 120, 1), "cache_epoch": (0, 9007199254740991, 1),
    "catalog_revision": (0, 9007199254740991, 1),
}

CHOICES.update(ADV_CHOICES)
RANGES.update(ADV_RANGES)

def choices_for(section, key):
    if section == "denoiser" and key == "apply_to":
        return ["Whole image", *DENOISER_REGIONS]
    if section == "grain" and key == "seed_mode":
        return ["time", "fixed"]
    if section == "sam" and key == "backend": return CHOICES["backend_sam"]
    if section == "global_seed" and key == "mode": return CHOICES["mode_seed"]
    return CHOICES.get(key)

from .presets import builtins, values, validate_profile
BUILTINS = builtins(DEFAULTS)
DEFAULTS["preset"] = copy.deepcopy(BUILTINS["qwen21"])


def normalize_section(section, default, supplied):
    target = copy.deepcopy(default)
    if not isinstance(supplied, dict):
        raise ValueError(f"Invalid {section} settings")
    for key, fallback in default.items():
        v = supplied.get(key, {} if key == "region_masks" else fallback)
        if section == "highlights_shadows" and key not in supplied:
            if key == "shadows":
                v = supplied.get("shadow_lift", fallback)
            elif key == "highlights" and "highlight_reduction" in supplied:
                reduction = supplied["highlight_reduction"]
                if type(reduction) not in (int, float):
                    raise ValueError("Invalid DetailerX highlight_reduction")
                v = -reduction
        # Early DetailerX builds exposed undocumented numeric NR preset
        # values 4-9. Current runtimes document only Default/#1/#2/#3;
        # migrate those old selections to the safe runtime default.
        if section == "dlss5" and key == "preset" and type(v) is int and 4 <= v <= 9:
            v = 0
        # The processor row toggle is the single stage bypass. Migrate the
        # former nested Style=Off state to that toggle and a valid style.
        if section == "dlss5" and key == "style" and str(v).startswith("off"):
            target["enabled"] = False
            v = "default"
        if key == "region_masks":
            if not isinstance(v, dict):
                raise ValueError(f"Invalid DetailerX {section}.region_masks")
            legacy_feather = supplied.get("mask_feather", 0)
            target[key] = {}
            for region, defaults in fallback.items():
                saved = v.get(region, {"feather": legacy_feather})
                if not isinstance(saved, dict):
                    raise ValueError(f"Invalid DetailerX {section}.region_masks.{region}")
                mask = {}
                for control, default_value in defaults.items():
                    value = saved.get(control, default_value)
                    lo, hi = MASK_LIMITS[control]
                    if (type(value) not in (int, float) or not math.isfinite(value)
                            or not lo <= value <= hi
                            or (control == "detector_size" and value % 32 != 0)
                            or (type(default_value) is int and int(value) != value)):
                        raise ValueError(f"Invalid DetailerX {section}.region_masks.{region}.{control}")
                    mask[control] = int(value) if type(default_value) is int else value
                target[key][region] = mask
            continue
        if key == "sam_override":
            if not isinstance(v,dict): raise ValueError(f"Invalid DetailerX {section}.sam_override")
            override=copy.deepcopy(fallback)
            for override_key,override_fallback in fallback.items():
                candidate=v.get(override_key,override_fallback)
                options=choices_for("sam",override_key)
                valid=(candidate in options) if options else (type(candidate) is bool if isinstance(override_fallback,bool) else isinstance(candidate,str))
                if not valid: raise ValueError(f"Invalid DetailerX {section}.sam_override.{override_key}")
                override[override_key]=candidate
            target[key]=override
            continue
        options = choices_for(section, key)
        if options and v not in options:
            raise ValueError(f"{section}.{key}: choose one of {options}")
        if isinstance(fallback, bool):
            valid = type(v) is bool
        elif isinstance(fallback, (int, float)):
            valid = type(v) in (int, float) and math.isfinite(v)
            if isinstance(fallback, int):
                valid = valid and int(v) == v
            if key in RANGES:
                lo, hi, _ = RANGES[key]
                valid = valid and lo <= v <= hi
        elif isinstance(fallback, list):
            valid = isinstance(v, list) and all(isinstance(x, (str, int)) and not isinstance(x, bool) for x in v)
        else:
            valid = isinstance(v, str)
        if key == "seedvr_model" and valid:
            valid = bool(re.fullmatch(r'[^/\\:\x00]+\.(?:safetensors|gguf)', v)) and "vae" not in v.lower()
        if not valid:
            raise ValueError(f"Invalid DetailerX {section}.{key}")
        target[key] = int(v) if type(fallback) is int else v
    return target


def stage_type(settings, name):
    if name in settings.get("passes", {}):
        return settings["passes"][name]["type"]
    return "anything" if name.startswith("detailer:") else name


def stage_settings(settings, name):
    if name in settings.get("passes", {}):
        return settings["passes"][name]["settings"]
    return settings["extra_detailers"][name] if name.startswith("detailer:") else settings[name]


def normalize(value, _preset=True):
    if isinstance(value, str):
        value = json.loads(value or "{}")
    if not isinstance(value, dict):
        raise ValueError("DetailerX settings must be a JSON object")
    source_version=value.get("version", 1)
    if source_version not in (1, 2, 3, 4, 5, 6, 7, 8, 9):
        raise ValueError("Unsupported DetailerX settings version; update WorkflowX")
    result = copy.deepcopy(DEFAULTS)
    for section, default in DEFAULTS.items():
        if section in ("version", "preset", "order", "visible", "extra_detailers", "passes"):
            continue
        supplied = value.get(section, default)
        if not isinstance(default, dict):
            if type(supplied) is not int or supplied < 0:
                raise ValueError(f"Invalid {section}")
            result[section] = supplied
            continue
        result[section] = normalize_section(section, default, supplied)
    extras=value.get('extra_detailers',{})
    custom_id=r'detailer:custom:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-5][0-9a-fA-F]{3}-[89aAbB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}'
    catalog_id=r'detailer:[a-z0-9][a-z0-9_]{0,79}'
    if not isinstance(extras,dict) or any(not isinstance(k,str) or not re.fullmatch(f'(?:{custom_id}|{catalog_id})',k) or not isinstance(v,dict) for k,v in extras.items()):
        raise ValueError('Invalid DetailerX additional detailers')
    result['extra_detailers']={}
    for stage,supplied in extras.items():
        supplied=copy.deepcopy(supplied)
        from .catalog import detailer_migration
        catalog_id=supplied.get('catalog_id',stage.split(':',1)[1])
        migration=detailer_migration(catalog_id)
        if migration and supplied.get('catalog_revision',0)<migration['catalog_revision']:
            supplied.update(migration)
        template=copy.deepcopy(DEFAULTS['anything']);merged=copy.deepcopy(template)
        merged.update(mask_concept=stage.split(':',1)[1].replace('_',' '),label=stage.split(':',1)[1].replace('_',' ').title(),catalog_id=stage.split(':',1)[1])
        for key,fallback in template.items():
            v=supplied.get(key,merged[key]);options=choices_for(stage,key)
            if key=='sam_override':
                if not isinstance(v,dict): raise ValueError(f'Invalid DetailerX {stage}.sam_override')
                override=copy.deepcopy(fallback)
                for override_key,override_fallback in fallback.items():
                    candidate=v.get(override_key,override_fallback);override_options=choices_for('sam',override_key)
                    valid=(candidate in override_options) if override_options else (type(candidate) is bool if isinstance(override_fallback,bool) else isinstance(candidate,str))
                    if not valid: raise ValueError(f'Invalid DetailerX {stage}.sam_override.{override_key}')
                    override[override_key]=candidate
                merged[key]=override
                continue
            if options and v not in options: raise ValueError(f'{stage}.{key}: choose one of {options}')
            if isinstance(fallback,bool): valid=type(v) is bool
            elif isinstance(fallback,(int,float)):
                valid=type(v) in (int,float) and math.isfinite(v) and (not isinstance(fallback,int) or int(v)==v)
                if key in RANGES: valid=valid and RANGES[key][0]<=v<=RANGES[key][1]
            elif isinstance(fallback,list): valid=isinstance(v,list) and all(isinstance(x,(str,int)) and not isinstance(x,bool) for x in v)
            else: valid=isinstance(v,str)
            if not valid: raise ValueError(f'Invalid DetailerX {stage}.{key}')
            merged[key]=int(v) if type(fallback) is int else v
        if any(type(x) is not int or x<0 for x in merged['class_ids']): raise ValueError(f'{stage}: invalid class IDs')
        if any(not isinstance(x,str) for x in merged['class_labels']) or (merged['class_labels'] and len(merged['class_labels'])!=len(merged['class_ids'])): raise ValueError(f'{stage}: invalid class labels')
        if not merged['label'].strip() or len(merged['label'])>120: raise ValueError(f'{stage}: label must contain 1–120 characters')
        result['extra_detailers'][stage]=merged
    order=value.get('order', list(ORDER))
    if source_version<4:
        order=[n for n in order if n in ORDER]
        insert=order.index('foot')+1 if 'foot' in order else len(order)
        for name in reversed(('hair','anything')):
            if name not in order: order.insert(insert,name)
    if isinstance(order, list) and "denoiser" not in order and "anything" in order:
        at = order.index("anything") + 1
        order = order[:at] + ["denoiser"] + order[at:]
    if isinstance(order, list) and "highlights_shadows" not in value and "highlights_shadows" not in order and "gamma" in order:
        at = order.index("gamma") + 1
        order = order[:at] + ["highlights_shadows"] + order[at:]
    if isinstance(order, list) and "sharpen" in order:
        migrated = [kind for kind in RESTORATION_PASSES if kind not in value and kind not in order]
        at = order.index("sharpen")
        order = order[:at] + migrated + order[at:]
    if source_version < 9 and isinstance(order, list) and "upscaler" in order:
        at = order.index("upscaler") + 1
        order = order[:at] + [kind for kind in SR if kind not in order] + order[at:]
    passes = value.get("passes", {})
    if not isinstance(passes, dict):
        raise ValueError("Invalid DetailerX passes")
    for name, item in passes.items():
        if not re.fullmatch(r"pass:[a-f0-9-]{36}", name) or not isinstance(item, dict):
            raise ValueError("Invalid DetailerX pass ID")
        kind, origin, label = (item.get(key) for key in ("type", "origin", "label"))
        if kind not in ORDER or not isinstance(origin, str) or not isinstance(label, str) or not label.strip():
            raise ValueError(f"Invalid DetailerX pass {name}")
        if origin != kind and not (kind == "anything" and re.fullmatch(f'(?:{custom_id}|{catalog_id})', origin)):
            raise ValueError(f"Invalid DetailerX pass origin {origin}")
        settings = normalize_section(kind, DEFAULTS[kind], item.get("settings"))
        if kind == "lens" and settings["blur_intensity"] % 2:
            raise ValueError("Lens blur intensity must be even")
        result["passes"][name] = dict(type=kind, origin=origin, label=label, settings=settings)
    expected=set(ORDER)|set(result['extra_detailers'])|set(passes)
    if not isinstance(order,list) or len(order)!=len(expected) or any(not isinstance(n,str) for n in order) or set(order)!=expected:
        raise ValueError('DetailerX order must contain every processor exactly once')
    result['order'] = list(order)
    visible = value.get('visible', DEFAULTS['visible'])
    if not isinstance(visible, dict) or any(k not in expected or type(v) is not bool for k,v in visible.items()):
        raise ValueError('Invalid DetailerX processor visibility')
    result['visible'].update(visible)
    if value.get('version',1)<3 and not value.get('realism',{}).get('enabled',True):
        for name in LEGACY_REALISM: result[name]['enabled']=False
    result['visible'].update({name:False for name in result['extra_detailers'] if name not in result['visible']})
    for name in (key for key in expected if stage_type(result,key) in DETAILERS):
        setting=stage_settings(result,name)
        if any(type(x) is not int or x<0 for x in setting['class_ids']): raise ValueError(f'{name}: invalid class IDs')
        if any(not isinstance(x,str) for x in setting['class_labels']) or (setting['class_labels'] and len(setting['class_labels'])!=len(setting['class_ids'])): raise ValueError(f'{name}: invalid class labels')
    for name in expected:
        target=stage_settings(result,name)
        if not result['visible'].get(name,False): target['enabled']=False
    if result['lens']['blur_intensity'] % 2:
        raise ValueError('Lens blur intensity must be even')
    if _preset:
        supplied = value.get("preset")
        if supplied is not None:
            result["preset"] = validate_profile(supplied)
        elif values(result) != BUILTINS["qwen21"]["values"]:
            result["preset"] = dict(id="legacy", label="Legacy — Modified settings", family="custom", revision=1, values=values(result))
    return result


def effective_sam(settings,stage):
    """Resolve an immutable SAM snapshot for one detailer."""
    if "apply_to" in stage:
        return {"enabled": False}
    strategy=stage.get("sam_strategy","inherit")
    if strategy=="detector_only":
        value=copy.deepcopy(settings["sam"]);value["enabled"]=False;value["source"]="detector_only"
    elif strategy=="override":
        value=copy.deepcopy(stage["sam_override"]);value["enabled"]=True;value["source"]="override"
    else:
        value=copy.deepcopy(settings["sam"]);value["source"]="global"
    return value
