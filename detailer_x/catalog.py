"""Ultralytics sidecar parsing and concept-oriented DetailerX catalog."""
from __future__ import annotations

import copy
import json
import os
import re
import tempfile
import threading
from pathlib import Path

from . import assets

_ALIASES = {
    "eyes": "eye", "feet": "foot", "tits": "breast", "nipple": "nipple",
    "pussy": "pussy", "vagina": "pussy", "vulva": "pussy", "booty": "ass",
    "asshole": "anus", "bush": "pubic_hair", "female_pubic_hair": "pubic_hair",
    "tounge_out": "tongue", "tongue_out": "tongue", "make_love": "sex",
    "upper_clothes": "upper_clothing", "lower_clothes": "lower_clothing",
}
for _synonym in ("ass", "booty", "buttock", "buttocks"):
    for _alias in (_synonym, f"{_synonym}_covered", f"{_synonym}_exposed",
                   f"covered_{_synonym}", f"exposed_{_synonym}"):
        _ALIASES[_alias] = "ass"

_ALIASES.update({"anus_exposed": "anus", "anus_covered": "anus",
                 "exposed_anus": "anus", "covered_anus": "anus"})

_LABELS = {
    "pubic_hair": "Pubic hair", "upper_clothing": "Upper clothing",
    "lower_clothing": "Lower clothing", "make_love": "Sex scene",
}
_GROUPS = {
    "face": "Anatomy & features", "eye": "Anatomy & features", "hair": "Anatomy & features",
    "lips": "Anatomy & features", "teeth": "Anatomy & features", "hand": "Anatomy & features",
    "foot": "Anatomy & features", "nail": "Anatomy & features", "belly": "Anatomy & features",
    "breast": "Anatomy & features", "nipple": "Anatomy & features", "pussy": "Anatomy & features",
    "penis": "Anatomy & features", "anus": "Anatomy & features", "ass": "Anatomy & features",
    "pubic_hair": "Anatomy & features", "skin": "Whole subject & skin", "person": "Whole subject & skin",
    "bikini": "Clothing & accessories", "dress": "Clothing & accessories",
    "footwear": "Clothing & accessories", "heels": "Clothing & accessories",
    "glasses": "Clothing & accessories", "lingerie": "Clothing & accessories",
    "underwear": "Clothing & accessories", "stockings": "Clothing & accessories",
    "upper_clothing": "Clothing & accessories", "lower_clothing": "Clothing & accessories",
}
_PROMPTS = {
    "face": "detailed realistic face, natural eyes, nose, lips, ears, eyebrows and eyelashes",
    "eye": "detailed realistic eyes, matching irises, natural eyelashes and catchlights",
    "hair": "detailed realistic hair strands, natural hair texture and clean hairline",
    "hand": "detailed realistic hands and fingers, defined natural fingernails",
    "foot": "detailed realistic feet, toes and toenails",
    "breast": "detailed realistic breast, areola and nipple texture",
    "nipple": "detailed realistic nipple and areola texture",
    "pussy": "detailed realistic vagina and labia, anatomically correct pussy",
    "penis": "detailed realistic penis, anatomically correct skin texture",
    "anus": "subtle natural detail, matching surrounding skin tone, texture and lighting, soft anatomical transition. one small round anus centered in the butt cleft, circular sphincter, subtle radial folds, natural perianal skin",
    "ass": "detailed realistic buttocks, natural skin texture",
    "skin": "detailed realistic natural skin texture and pores",
    "lips": "detailed realistic lips, natural texture and clean contours", "teeth": "detailed natural teeth and gums, clean realistic enamel",
    "nail": "detailed natural fingernails, clean edges and realistic texture", "areola": "detailed realistic areola texture and natural skin transition",
    "belly_seg": "detailed realistic abdomen, natural skin folds and navel", "pubic_hair": "detailed natural pubic hair strands and skin transition",
    "person": "detailed coherent person, natural anatomy, clothing and skin texture",
    "bikini": "detailed realistic bikini fabric, seams and fit", "dress": "detailed realistic dress fabric, seams, folds and construction",
    "footwear": "detailed realistic footwear, materials, laces, soles and edges", "heels": "detailed realistic high heels, materials, straps and soles",
    "glasses": "detailed realistic glasses frames, lenses and reflections", "lingerie": "detailed realistic lingerie fabric, lace, seams and fit",
    "leather_lingerie": "detailed realistic leather lingerie, grain, stitching and reflections", "underwear": "detailed realistic underwear fabric, seams and fit",
    "stockings": "detailed realistic stockings, weave, edges and skin transition", "upper_clothing": "detailed realistic upper clothing fabric, seams and folds",
    "lower_clothing": "detailed realistic lower clothing fabric, seams and folds", "shorts": "detailed realistic shorts fabric, seams and folds",
    "skirt": "detailed realistic skirt fabric, pleats, seams and folds", "trousers": "detailed realistic trousers fabric, seams and folds",
    "vest": "detailed realistic vest fabric, seams and fit", "vest_dress": "detailed realistic vest dress fabric, seams and folds",
    "sling": "detailed realistic sling garment, straps, seams and fit", "sling_dress": "detailed realistic sling dress, straps, seams and folds",
    "long_sleeved_dress": "detailed realistic long-sleeved dress, fabric, seams and folds", "short_sleeved_dress": "detailed realistic short-sleeved dress, fabric, seams and folds",
    "long_sleeved_outwear": "detailed realistic long-sleeved outerwear, fabric, seams and folds", "short_sleeved_outwear": "detailed realistic short-sleeved outerwear, fabric, seams and folds",
    "long_sleeved_shirt": "detailed realistic long-sleeved shirt, fabric, seams and folds", "short_sleeved_shirt": "detailed realistic short-sleeved shirt, fabric, seams and folds",
    "chains": "detailed realistic chains, metal links and reflections", "chocker": "detailed realistic choker, material, fastener and fit",
    "rope": "detailed realistic rope fibres, knots and contact shadows", "dildo": "detailed realistic dildo material, shape and highlights",
    "watermark": "clean coherent image area without watermark artifacts", "tongue": "detailed realistic tongue, mouth texture and natural shading",
    "cum": "detailed realistic fluid texture, highlights and contact", "blowjob": "coherent realistic oral sex anatomy and contact",
    "flashing_tits": "coherent realistic exposed breasts, hands, clothing and anatomy", "from_behind": "coherent realistic rear-view anatomy, pose and contact",
    "lesbian": "coherent realistic female intimacy, anatomy, pose and contact", "sex": "coherent realistic sexual anatomy, pose and contact",
    "shower": "detailed realistic shower scene, water, wet surfaces and reflections", "clothed": "detailed coherent clothing, fabric, seams and fit",
    "item": "detailed realistic selected object, clean shape, texture and edges",
}
_DETAILER_DEFAULTS = {
    "anus": {
        "detector": "internal:ultralytics/bbox/sexual_elements_yolo11m.pt",
        "class_ids": [1], "class_labels": ["Asshole"],
        "denoise": 0.25,
        "feather": 18, "noise_mask": True, "force_inpaint": True,
        "bbox_threshold": 0.7, "bbox_dilation": 1, "bbox_crop_factor": 1.5,
        "detector_proposal": "native", "sam_detection_hint": "center-1",
        "sam_dilation": 1, "sam_threshold": 0.85, "sam_bbox_expansion": 0,
        "sam_mask_hint_threshold": 0.7, "sam_mask_hint_use_negative": "False",
        "drop_size": 10, "prompt_mode": "replace", "inpaint_model": False,
        "noise_mask_feather": 5, "tiled_encode": False, "tiled_decode": False,
    },
}
_DETAILER_REVISIONS = {"anus": 1}
_BUILTIN = {"face", "breast", "pussy", "hand", "foot", "hair"}
_CACHE_FILE = assets.ROOT / "local" / "detector_metadata.json"
_MAPPING_FILE = assets.ROOT / "local" / "detector_mappings.json"
_MAPPING_LOCK = threading.Lock()


def detailer_migration(concept: str) -> dict:
    """Return versioned catalog-owned fields for an existing saved detailer."""
    revision = _DETAILER_REVISIONS.get(concept, 0)
    if not revision:
        return {}
    return {
        **copy.deepcopy(_DETAILER_DEFAULTS.get(concept, {})),
        "prompt": _PROMPTS[concept],
        "mask_concept": concept.replace("_", " "),
        "catalog_revision": revision,
    }


def _slug(value: str) -> str:
    value = re.sub(r"[^a-z0-9]+", "_", value.strip().lower()).strip("_") or "item"
    return _ALIASES.get(value, value)


def parse_sidecar(path: Path) -> dict:
    text = path.read_text(encoding="utf-8", errors="replace")
    fields = {}
    for line in text.splitlines():
        if ":" in line:
            key, value = line.split(":", 1)
            fields[key.strip().lower().replace(" ", "_").replace("-", "_")] = value.strip()
    classes = []
    for match in re.finditer(r"\[(\d+)\]\s*([^,]+)", fields.get("classes", "")):
        classes.append({"id": int(match.group(1)), "label": match.group(2).strip()})
    return {"text": text.strip(), "fields": fields, "classes": classes}


def _read_detector_cache():
    try:
        data = json.loads(_CACHE_FILE.read_text(encoding="utf-8"))
        if data.get("version") == 1 and isinstance(data.get("models"), dict):
            return data["models"]
    except (OSError, ValueError, AttributeError):
        pass
    return {}


def _write_local_json(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf-8", dir=path.parent,
                                         delete=False) as stream:
            temporary = stream.name
            json.dump(payload, stream, ensure_ascii=False)
        os.replace(temporary, path)
    finally:
        if temporary and os.path.exists(temporary):
            os.unlink(temporary)


def _cached_metadata(path, cache):
    key, size, mtime = assets.signature(path)
    entry = cache.get(key)
    if isinstance(entry, dict) and entry.get("signature") == [size, mtime]:
        return entry
    return None


def _inspect_checkpoint(path):
    from ultralytics import YOLO

    model = YOLO(str(path))
    names = getattr(model, "names", {}) or {}
    if isinstance(names, (list, tuple)):
        names = dict(enumerate(names))
    classes = [{"id": int(index), "label": str(label)} for index, label in names.items()
               if str(label).strip()]
    if not classes:
        raise ValueError("Checkpoint does not expose any detector classes")
    return {"classes": classes, "task": {"detect": "bbox", "segment": "segm"}.get(model.task)}


def model_metadata(identifier: str, inspect=False, cache=None) -> dict:
    path = assets.resolve(identifier, "ultralytics")
    sidecar = path.with_suffix(".txt")
    meta = parse_sidecar(sidecar) if sidecar.is_file() else {"text": "", "fields": {}, "classes": []}
    task = meta["fields"].get("impact_category") or ("segm" if "segm" in path.parts else "bbox")
    discovered = False
    if not meta["classes"]:
        known = _cached_metadata(path, _read_detector_cache() if cache is None else cache)
        if known is None and inspect:
            known = _inspect_checkpoint(path)
        if known:
            meta["classes"] = known["classes"]
            task = known["task"] or task
            discovered = True
    return {"id": identifier, "task": task, "description": meta["text"],
            "classes": meta["classes"], "discovered": discovered}


def refresh_catalog():
    inventory = assets.inventory("ultralytics", enrich=False)
    previous = _read_detector_cache()
    updated = {}
    failures = []
    scanned = reused = 0
    for item in inventory:
        identifier = item["id"]
        try:
            path = assets.resolve(identifier, "ultralytics")
            meta = model_metadata(identifier, cache={})
            if meta["classes"]:
                continue
            key, size, mtime = assets.signature(path)
            known = _cached_metadata(path, updated) or _cached_metadata(path, previous)
            if known is None:
                known = _inspect_checkpoint(path)
                if assets.signature(path) != (key, size, mtime):
                    raise OSError("Checkpoint changed during inspection")
                scanned += 1
            else:
                reused += 1
            updated[key] = {**known, "signature": [size, mtime]}
        except Exception as exc:
            failures.append({"id": identifier, "error": str(exc)})
    _write_local_json(_CACHE_FILE, {"version": 1, "models": updated})
    catalog = build_catalog(inventory, updated)
    refreshed_assets = [
        {**item, "description": model["description"]} if model["description"] else item
        for item, model in zip(inventory, catalog["models"])
    ]
    return {"assets": refreshed_assets, "detector_catalog": catalog,
            "scanned": scanned, "reused": reused, "failures": failures}


def _read_mappings():
    try:
        data = json.loads(_MAPPING_FILE.read_text(encoding="utf-8"))
        if data.get("version") == 1 and isinstance(data.get("overrides"), dict):
            return data["overrides"]
    except FileNotFoundError:
        pass
    return {}


def _mapping_entry(model, item, manual=False):
    return {"id": model["id"], "class_id": item["id"], "class_label": item["label"],
            "task": model["task"], "discovered": model.get("discovered", False), "manual": manual}


def save_mappings(changes):
    if not isinstance(changes, list) or not changes:
        raise ValueError("Expected a list of detector mapping changes")
    with _MAPPING_LOCK:
        catalog = build_catalog()
        concepts = {entry["id"] for entry in catalog["concepts"]}
        models = {entry["id"]: entry for entry in catalog["models"]}
        overrides = catalog["overrides"]
        for change in changes:
            if not isinstance(change, dict):
                raise ValueError("Invalid detector mapping")
            concept, identifier = change.get("concept"), change.get("detector")
            if (not isinstance(concept, str) or concept not in concepts
                    or not isinstance(identifier, str) or identifier not in models or "classes" not in change):
                raise ValueError("The selected processor or detector is no longer available")
            classes = change["classes"]
            entries = overrides.setdefault(concept, {})
            if classes is None:
                entries.pop(identifier, None)
            else:
                available = {item["id"]: item["label"] for item in models[identifier]["classes"]}
                if not isinstance(classes, list) or any(
                    not isinstance(item, dict) or type(item.get("id")) is not int
                    or item["id"] not in available or available[item["id"]] != item.get("label")
                    for item in classes
                ):
                    raise ValueError("Detector classes changed. Refresh mappings and select the classes again.")
                entries[identifier] = [
                    {"id": index, "label": available[index]} for index in dict.fromkeys(item["id"] for item in classes)
                ]
            if not entries:
                overrides.pop(concept, None)
        _write_local_json(_MAPPING_FILE, {"version": 1, "overrides": overrides})
        return build_catalog()


def _concept_entry(concept, raw):
    return {
        "id": concept, "label": _LABELS.get(concept, concept.replace("_", " ").title()),
        "group": _GROUPS.get(concept, "Scene & objects"),
        "prompt": _PROMPTS.get(concept, f"detailed realistic {concept.replace('_', ' ')} texture and structure"),
        "mask_concept": raw.replace("_", " "), "models": [], "builtin": concept in _BUILTIN,
        "detailer_defaults": _DETAILER_DEFAULTS.get(concept, {}),
        "detailer_revision": _DETAILER_REVISIONS.get(concept, 0),
        "broad": _GROUPS.get(concept, "Scene & objects") == "Scene & objects",
    }


def build_catalog(inventory=None, cache=None) -> dict:
    models, concepts = {}, {}
    if inventory is None:
        inventory = assets.inventory("ultralytics", enrich=False)
    if cache is None:
        cache = _read_detector_cache()
    for item in inventory:
        try:
            meta = model_metadata(item["id"], cache=cache)
        except (FileNotFoundError, ValueError, OSError):
            meta = {"id": item["id"], "task": "unknown", "description": "", "classes": []}
        models[item["id"]] = {**item, **meta}
        for cls in meta["classes"]:
            raw = cls["label"]
            concept = _slug(raw)
            # Dedicated one-class checkpoints sometimes publish the placeholder "item".
            if concept == "item":
                stem = Path(item["id"]).stem.lower()
                concept = next((name for name in ("pussy", "penis", "breast") if name in stem), "item")
            entry = concepts.setdefault(concept, _concept_entry(concept, raw))
            entry["models"].append(_mapping_entry(models[item["id"]], cls))
    overrides = _read_mappings()
    for concept in _BUILTIN | {"ass", "anus"} | set(overrides):
        if concept not in concepts:
            concepts[concept] = _concept_entry(concept, concept)
    for concept, entry in concepts.items():
        manual = overrides.get(concept, {})
        entry["automatic_models"] = entry["models"]
        entry["models"] = [row for row in entry["models"] if row["id"] not in manual]
        for identifier, selected in manual.items():
            model = models.get(identifier)
            if model is None:
                continue
            available = {item["id"]: item for item in model["classes"]}
            for item in selected:
                current = available.get(item["id"])
                if current and current["label"] == item["label"]:
                    entry["models"].append(_mapping_entry(model, current, manual=True))
    groups = ["Anatomy & features", "Clothing & accessories", "Whole subject & skin", "Scene & objects"]
    return {"groups": groups, "models": list(models.values()), "overrides": overrides,
            "concepts": sorted(concepts.values(), key=lambda x: (groups.index(x["group"]), x["label"].lower()))}
