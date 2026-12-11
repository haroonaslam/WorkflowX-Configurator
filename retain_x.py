"""Protect face boxes or text-guided segmentation masks during latent sampling."""

import torch

from .retain_face_x import paint_faces, protect_latent


CONCEPTS = {
    "Face": "face",
    "Head": "human head",
    "Subject (Person)": "person",
    "Skin": "exposed human skin",
    "Custom": "",
}
YOLO_SEGMENTERS = {
    "Subject (Person)": "person_yolov8m-seg.pt",
    "Skin": "skin_yolov8m-seg_400.pt",
    "Hair": "hair_yolov8n-seg_60.pt",
}
AUTO = "Auto"


def sam3_models():
    from .detailer_x import sam3_inventory

    names = [entry["id"].split(":", 1)[1] for entry in sam3_inventory()]
    return sorted(names, key=lambda name: ("sam3.1" not in name.lower(), name.casefold()))


def sam3_segments(frame, concept, checkpoint, confidence):
    from .detailer_x.sam_backends import sam3

    _, segments = sam3(
        frame, [],
        {"sam3_mode": "concept_only", "mask_concept": concept,
         "sam3_threshold": confidence, "bbox_crop_factor": 1.0},
        {"model": f"checkpoint:{checkpoint}"},
    )
    return segments


def find_segmenter(concept):
    from .detailer_x.assets import resolve

    name = YOLO_SEGMENTERS.get(concept)
    if name:
        for origin in ("internal", "comfy"):
            identifier = f"{origin}:ultralytics/segm/{name}"
            try:
                resolve(identifier, "ultralytics")
            except FileNotFoundError:
                continue
            return identifier
    return None


def yolo_segments(frame, detector, confidence):
    from .detailer_x.processing import detections

    regions = detections(frame[..., :3], {
        "detector": detector, "bbox_threshold": confidence, "drop_size": 0,
        "bbox_dilation": 0, "bbox_crop_factor": 1.0, "retina_masks": True,
    })
    return [mask for _, _, mask in regions]


def paint_segments(mask, segments, margin, feather):
    import numpy as np

    if not segments:
        return False

    region = np.maximum.reduce(segments) > .5
    if not region.any():
        return False
    if margin or feather:
        import cv2

        distance = cv2.distanceTransform((~region).astype(np.uint8), cv2.DIST_L2, cv2.DIST_MASK_PRECISE)
        if feather:
            weight = (1 - (distance - margin).clip(min=0) / feather).clip(0, 1)
            region = weight * weight * (3 - 2 * weight)
        else:
            region = distance <= margin
    mask.copy_(torch.from_numpy(region))
    return True


class RetainX:
    CATEGORY = "WorkflowX/Image Editing"
    DESCRIPTION = "Protect a selected concept during refinement by masking denoising in the latent."
    FUNCTION = "protect"
    RETURN_TYPES = ("LATENT", "MASK")
    RETURN_NAMES = ("latent", "protection_mask")
    OUTPUT_TOOLTIPS = ("Connect to the refiner's latent input.", "White marks protected areas.")

    @classmethod
    def INPUT_TYPES(cls):
        inputs = {
            "original_image": ("IMAGE", {"tooltip": "Use the same image as VAE Encode."}),
            "latent": ("LATENT", {"tooltip": "Use the latent that goes into the refiner."}),
            "concept": (list(CONCEPTS), {"tooltip": "Select a region to protect on every matching instance."}),
            "custom_concept": ("STRING", {
                "default": "", "tooltip": "For Custom, enter one short label, such as eyeglasses or dog.",
            }),
            "sam3_checkpoint": ([AUTO, *sam3_models()], {
                "tooltip": "Auto uses a local YOLO segmenter when available, otherwise SAM3. Choose a checkpoint to use SAM3 directly for concepts other than Face.",
            }),
            "confidence": ("FLOAT", {
                "default": .5, "min": 0, "max": 1, "step": .01,
                "tooltip": "Minimum detection confidence for concepts other than Face.",
            }),
            "protection_strength": ("INT", {
                "default": 100, "min": 0, "max": 100,
                "tooltip": "Protection as a percentage. Zero passes the latent through.",
            }),
            "margin": ("INT", {"default": 0, "min": 0, "max": 256, "tooltip": "Extra pixels outside the region."}),
            "feather": ("INT", {
                "default": 16, "min": 0, "max": 256, "tooltip": "Soft transition outside the protected area.",
            }),
        }
        return {"required": inputs}

    def protect(self, original_image, latent, concept="Face", custom_concept="", sam3_checkpoint=AUTO,
                confidence=.5, protection_strength=100, margin=0, feather=16):
        query = custom_concept.strip() if concept == "Custom" else CONCEPTS[concept]
        detector = None
        hair_detector = None
        checkpoint = sam3_checkpoint
        if protection_strength and concept != "Face":
            if not query:
                raise ValueError("RetainX needs a short label in Custom Concept.")
            if checkpoint == AUTO:
                detector = find_segmenter(concept)
                if detector is None:
                    models = sam3_models()
                    if not models:
                        raise RuntimeError("RetainX needs a SAM3 checkpoint in ComfyUI/models/checkpoints for this concept.")
                    checkpoint = models[0]
            if concept == "Head" and sam3_checkpoint == AUTO:
                hair_detector = find_segmenter("Hair")

        def paint_frame(frame, mask):
            if concept == "Face":
                return paint_faces(frame, mask, margin, feather)
            if detector:
                segments = yolo_segments(frame, detector, confidence)
            else:
                segments = sam3_segments(frame, query, checkpoint, confidence)
            if concept == "Head":
                hair = (yolo_segments(frame, hair_detector, confidence) if hair_detector else
                        sam3_segments(frame, "hair", checkpoint, confidence))
                segments.extend(hair)
                matched = paint_segments(mask, segments, margin, feather)
                # The head and hair models can omit the face, especially with hats.
                return paint_faces(frame, mask, margin, feather) or matched
            return paint_segments(mask, segments, margin, feather)

        return protect_latent(
            original_image, latent, protection_strength, paint_frame, label="RetainX", concept=query,
        )
