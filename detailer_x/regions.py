"""Apply finishing effects within detected regions at the current pass resolution."""

from .config import MASK_DEFAULTS


def region_detector(region):
    if region == "Face":
        return "comfy:ultralytics/segm/face_yolov8m-seg_60.pt"
    filename = "skin_yolov8m-seg_400.pt" if region == "Skin" else "person_yolov8m-seg.pt"
    return f"internal:ultralytics/segm/{filename}"


def load_region_detector(region):
    from ultralytics import YOLO
    from .assets import resolve

    model = YOLO(str(resolve(region_detector(region), "ultralytics")))
    label = region.lower() if region in ("Skin", "Face") else "person"
    class_id = next((index for index, name in model.names.items() if name.lower() == label), None)
    if class_id is None:
        raise ValueError(f"Region detector has no {label} class")
    return model, class_id, label


def frame_mask(model, frame, class_id, region, feather, diagnostics=None, *,
               confidence=MASK_DEFAULTS["confidence"], iou=MASK_DEFAULTS["iou"], grow=0,
               detector_size=MASK_DEFAULTS["detector_size"]):
    import numpy as np
    import torch
    from PIL import Image, ImageFilter
    from .processing import pil

    prediction = model(pil(frame[..., :3]), classes=[class_id], device="cpu",
                       imgsz=detector_size, retina_masks=True, verbose=False, conf=confidence, iou=iou)[0]
    if prediction.masks is None or not len(prediction.masks.data):
        return None
    mask = prediction.masks.data.amax(dim=0).detach().cpu().float()
    if tuple(mask.shape) != tuple(frame.shape[:2]):
        raise ValueError("Segmentation mask dimensions differ from the pass input")
    if not mask.any():
        return None
    if diagnostics is not None:
        diagnostics["detector"].append(mask.to(torch.uint8) * 255)
        diagnostics["region_counts"].append(len(prediction.masks.data))
    if region == "Background":
        mask = 1 - mask
    if grow:
        # Two 1-D passes produce a square dilation without a quadratic kernel.
        radius = abs(grow)
        size = 2 * radius + 1
        expanded = (mask if grow > 0 else 1 - mask)[None, None]
        expanded = torch.nn.functional.max_pool2d(expanded, (1, size), stride=1, padding=(0, radius))
        expanded = torch.nn.functional.max_pool2d(expanded, (size, 1), stride=1, padding=(radius, 0))[0, 0]
        mask = expanded if grow > 0 else 1 - expanded
    if diagnostics is not None:
        diagnostics["refined"].append(mask.to(torch.uint8) * 255)
    if feather:
        bitmap = Image.fromarray((mask.numpy() * 255).round().astype(np.uint8))
        softened = np.array(bitmap.filter(ImageFilter.GaussianBlur(feather)), dtype=np.float32)
        mask = torch.from_numpy(softened / 255)
    return mask.unsqueeze(-1)


def finish(image, kind, settings, diagnostics=None):
    from . import processing
    from .advanced_config import ADVANCED, restoration_bypassed
    from .progress import report

    if restoration_bypassed(kind, settings):
        return image
    if kind in ADVANCED:
        from .advanced_processing import process
    else:
        process = processing.realism
    region = settings.get("apply_to", "Whole image")
    if region == "Whole image":
        return process(image, kind, settings)

    import torch
    model, class_id, label = load_region_detector(region)
    if diagnostics is not None:
        diagnostics.update(detector=[], refined=[], blend=[], region_counts=[], processed_counts=[],
                           messages=[], classes=[label], backend="segmentation", detector_model=region_detector(region))
    mask_settings = settings.get("region_masks", {}).get(region)
    if mask_settings is None:
        mask_settings = dict(MASK_DEFAULTS, feather=settings.get("mask_feather", 0))
    output = None
    for index, frame in enumerate(image):
        processing.cancelled()
        mask = frame_mask(model, frame, class_id, region, diagnostics=diagnostics, **mask_settings)
        if diagnostics is not None:
            if mask is None:
                zero = torch.zeros(frame.shape[:2], dtype=torch.uint8)
                for key in ("detector", "refined", "blend"):
                    diagnostics[key].append(zero)
                diagnostics["region_counts"].append(0)
            else:
                diagnostics["blend"].append((mask[..., 0] * 255).round().to(torch.uint8))
            diagnostics["processed_counts"].append(diagnostics["region_counts"][-1])
            diagnostics["messages"].append(f"{region} correction" if mask is not None else f"Skipped {region}: no detection")
        if mask is None:
            report(f"Frame {index + 1}: skipped {region} correction (no detection)")
            if output is not None:
                output[index] = frame
            continue
        if kind == "fs_edge_blend":
            if output is None:
                output = image.clone()
            # Each pair shares a mask weight so an edge cannot darken one side
            # simply because the selected region excludes the other side.
            output[index:index + 1] = process(image[index:index + 1], kind, settings, region_mask=mask[None])
            continue
        if output is None:
            # Process the original batch once to preserve seeded per-frame effects.
            output = process(image, kind, settings).clone()
            output[:index] = image[:index]
        output[index] = frame.lerp(output[index], mask)
    if diagnostics is not None:
        for key in ("detector", "refined", "blend"):
            diagnostics[key] = torch.stack(diagnostics[key])
    return image if output is None else output
