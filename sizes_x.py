"""Megapixel and aspect-ratio presets for WorkflowX."""

import json
import math


def resolve_size(state="{}"):
    try:
        data = json.loads(state)
        rows = data.get("rows") or [{}]
        index = int(data.get("selected", 0))
        row = rows[index if 0 <= index < len(rows) else 0]
        if row.get("exact"):
            axes = [int(row["width"]), int(row["height"])]
        else:
            a, b = map(int, row.get("ratio", "1:1").split(":"))
            mp = float(row.get("mp", 1))
            if min(a, b, mp) <= 0 or not math.isfinite(mp):
                raise ValueError("Invalid size target")
            side = math.sqrt(mp) * 1024
            factor = math.sqrt(min(a, b) / max(a, b))
            axes = [side * factor, side / factor]
        step = data.get("snap")
        step = step if step in (8, 16, 32, 64) else 1
        dims = [math.floor(min(16384, max(64, n)) / step + 0.5) * step for n in axes]
        w, h = sorted(dims, reverse=data.get("orientation") == "landscape")
        return w, h, max(1, min(64, int(data.get("batch", 1))))
    except (AttributeError, IndexError, KeyError, OverflowError, TypeError, ValueError):
        return 1024, 1024, 1


class SizesX:
    CATEGORY = "WorkflowX/Utilities"
    DESCRIPTION = "Choose a megapixel and aspect-ratio preset, or an exact size. Hover a row for the oriented, snapped pixel dimensions. One MP is 1024 × 1024 pixels."
    RETURN_TYPES = ("INT", "INT", "LATENT")
    RETURN_NAMES = ("width", "height", "latent")
    FUNCTION = "generate"

    @classmethod
    def INPUT_TYPES(cls):
        return {"required": {"state": ("STRING", {"default": "{}", "defaultInput": False})}}

    def generate(self, state="{}"):
        from nodes import EmptyLatentImage

        width, height, batch = resolve_size(state)
        latent, = EmptyLatentImage().generate(width, height, batch)
        return width, height, latent
