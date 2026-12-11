import copy
import sys
import uuid
from pathlib import Path

import pytest
import torch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import detailer_x as dx
from detailer_x import config, processing, regions


def add_pass(state, kind, **changes):
    key = f"pass:{uuid.uuid4()}"
    settings = dict(copy.deepcopy(state[kind]), **changes)
    state["passes"][key] = dict(type=kind, origin=kind, label=f"{kind} 2", settings=settings)
    state["order"].insert(state["order"].index(kind) + 1, key)
    state["visible"][key] = True
    return key


@pytest.mark.parametrize("kind", config.ORDER)
def test_duplicate_roundtrip(kind):
    state = copy.deepcopy(config.DEFAULTS)
    key = add_pass(state, kind)
    saved = config.normalize(state)
    assert saved == config.normalize(saved)
    assert dx.stage_type(saved, key) == kind
    assert dx.stage_settings(saved, key) == state[kind]
    assert (key in dx.all_detailers(saved)) == (kind in config.DETAILERS)


def test_highlights_shadows_old_workflow_and_independent_signed_controls(monkeypatch):
    old = copy.deepcopy(config.DEFAULTS)
    old.pop("highlights_shadows")
    old["order"].remove("highlights_shadows")
    del old["visible"]["highlights_shadows"]
    state = config.normalize(old)
    tone = state["highlights_shadows"]
    assert not tone["enabled"] and not state["visible"]["highlights_shadows"]
    assert [s for s in state["order"] if s != "highlights_shadows"] == old["order"]
    assert tone["apply_to"] == "Whole image" and tone["region_masks"]["Subject"]["feather"] == 0
    monkeypatch.setattr(processing, "cancelled", lambda: None)
    ramp = torch.linspace(0, 1, 257).view(1, 1, -1, 1).repeat(2, 1, 1, 4)
    ramp[..., 3] = 0.37
    def apply(shadows, highlights):
        return regions.finish(ramp, "highlights_shadows", dict(tone, shadows=shadows, highlights=highlights))
    assert torch.equal(apply(0, 0), ramp)
    lifted, lowered, both = apply(100, 0), apply(0, -100), apply(100, -100)
    assert torch.equal(lifted[:, :, 128:], ramp[:, :, 128:])
    assert torch.equal(lowered[:, :, :129], ramp[:, :, :129])
    assert torch.all(lifted[:, :, :128, 0] > ramp[:, :, :128, 0])
    assert torch.all(lowered[:, :, 129:, 0] < ramp[:, :, 129:, 0])
    assert torch.equal(both[:, :, :128], lifted[:, :, :128])
    assert torch.equal(both[:, :, 128:], lowered[:, :, 128:])
    assert torch.all(torch.diff(both[..., 0], dim=2) >= 0)
    assert torch.equal(both[..., 3], ramp[..., 3])
    opposite = apply(-100, 100)
    assert torch.all(opposite[:, :, 1:128, 0] < ramp[:, :, 1:128, 0])
    assert torch.all(opposite[:, :, 129:-1, 0] > ramp[:, :, 129:-1, 0])
    assert torch.equal(apply(-100, 0)[:, :, 128:], ramp[:, :, 128:])
    assert torch.equal(apply(0, 100)[:, :, :129], ramp[:, :, :129])
    old["highlights_shadows"] = {"shadow_lift": 65, "highlight_reduction": 37}
    old["order"] = state["order"]
    migrated = config.normalize(old)["highlights_shadows"]
    assert (migrated["shadows"], migrated["highlights"]) == (65, -37)


def test_cached_and_selective_pass(monkeypatch):
    state = copy.deepcopy(config.DEFAULTS)
    for name in state["order"]:
        state[name]["enabled"] = False
    state["visible"]["rgb"] = True
    state["rgb"].update(enabled=True, R=10)
    key = add_pass(state, "rgb", B=20)
    image = torch.zeros(1, 8, 8, 3)
    monkeypatch.setattr(processing, "cancelled", lambda: None)
    inputs = dict(model=None, clip=None, vae=None, positive=[], negative=[], image=image)
    node = dx.DetailerX()
    first = node.process(**inputs, settings=state)
    assert first[1]["stages"][-1]["id"] == key
    assert torch.allclose(first[0][0,0,0], torch.tensor([20.,0.,20.])/255)
    assert node.process(**inputs, settings=state)[1]["stages"][-1]["state"] == "cached"
    state["passes"][key]["settings"]["R"] = 30
    edited = node.process(**inputs, settings=state)
    assert [s["state"] for s in edited[1]["stages"]] == ["cached","processed"]
    selective = node.process_selective(inputs, state, key, "original", "remask", None)
    assert torch.allclose(selective[0][0,0,0], torch.tensor([30.,0.,20.])/255)


@pytest.mark.parametrize("region", ["Subject","Skin","Background"])
def test_region_union_and_feather(region):
    from types import SimpleNamespace
    masks = torch.zeros(2, 32, 48)
    masks[0,8:18,8:17] = 1
    masks[1,8:18,28:37] = 1
    model = lambda *args, **kwargs: [SimpleNamespace(masks=SimpleNamespace(data=masks))]
    frame = torch.zeros(32,48,3)
    hard = regions.frame_mask(model,frame,0,region,0)
    expected = masks.amax(0)
    assert torch.equal(hard[...,0], 1-expected if region=="Background" else expected)
    soft = regions.frame_mask(model,frame,0,region,3)
    assert ((soft>0)&(soft<1)).any()
    assert regions.frame_mask(lambda *a,**k:[SimpleNamespace(masks=None)],frame,0,region,3) is None


def test_legacy_mask_feather_migrates_on_base_and_copied_passes():
    state = copy.deepcopy(config.DEFAULTS)
    state["rgb"].pop("region_masks")
    state["rgb"]["mask_feather"] = 7
    key = add_pass(state, "rgb", mask_feather=3, apply_to="Background")
    saved = config.normalize(state)
    masks = saved["rgb"]["region_masks"]
    copied_masks = saved["passes"][key]["settings"]["region_masks"]
    assert all(mask == dict(config.MASK_DEFAULTS, feather=7) for mask in masks.values())
    assert all(mask == dict(config.MASK_DEFAULTS, feather=3) for mask in copied_masks.values())
    copied_masks["Background"]["grow"] = -4
    assert copied_masks["Skin"]["grow"] == masks["Background"]["grow"] == 0
    assert config.normalize(saved) == saved
    copied_masks["Background"]["grow"] = 101
    with pytest.raises(ValueError, match=r"region_masks\.Background\.grow"):
        config.normalize(saved)


@pytest.mark.parametrize(("region", "grow"), [
    ("Subject", 2), ("Subject", -2), ("Background", 2), ("Background", -2),
])
def test_region_offset_before_feather(region, grow):
    from types import SimpleNamespace
    import numpy as np
    from PIL import Image, ImageFilter

    mask = torch.zeros(1, 30, 30)
    mask[:, 10:20, 10:20] = 1
    calls = []

    def detect(*args, **kwargs):
        calls.append(kwargs)
        return [SimpleNamespace(masks=SimpleNamespace(data=mask))]

    frame = torch.zeros(30, 30, 3)
    diagnostics = dict(detector=[], refined=[], region_counts=[])
    result = regions.frame_mask(detect, frame, 0, region, 3, diagnostics, confidence=0.45, iou=0.55, grow=grow)
    assert (calls[0]["conf"], calls[0]["iou"]) == (0.45, 0.55)
    assert torch.equal(diagnostics["detector"][0], mask[0].byte() * 255)
    expected = torch.zeros(30, 30, dtype=torch.uint8)
    delta = grow if region == "Subject" else -grow
    expected[10-delta:20+delta, 10-delta:20+delta] = 255
    if region == "Background":
        expected = 255 - expected
    assert torch.equal(diagnostics["refined"][0], expected)
    blurred = np.array(Image.fromarray(expected.numpy()).filter(ImageFilter.GaussianBlur(3)))
    assert torch.equal(result[..., 0], torch.from_numpy(blurred).float() / 255)


@pytest.mark.parametrize("region", ["Skin", "Background"])
def test_regional_copy_mixed_batch_cache_and_selective(monkeypatch, region):
    from types import SimpleNamespace
    import ultralytics

    mask = torch.zeros(1,16,24)
    mask[:,4:10,8:16] = 1
    class Detector:
        names = {0: "skin" if region == "Skin" else "person"}
        def __init__(self, path):
            pass
        def __call__(self, image, **kwargs):
            detected = SimpleNamespace(data=mask) if image.getpixel((0,0))[0] else None
            return [SimpleNamespace(masks=detected)]

    monkeypatch.setattr(ultralytics, "YOLO", Detector)
    monkeypatch.setattr(processing, "cancelled", lambda: None)
    state = copy.deepcopy(config.DEFAULTS)
    for name in state["order"]:
        state[name]["enabled"] = False
    key = add_pass(state,"rgb",enabled=True,apply_to=region,R=7,G=5,B=5)
    image = torch.zeros(3,16,24,4)
    image[1] = 0.4
    inputs = dict(model=None,clip=None,vae=None,positive=[],negative=[],image=image)
    node = dx.DetailerX()
    output, bundle, masks = node.process(**inputs,settings=state)
    expected = image.clone()
    blend = mask[0] if region == "Skin" else 1 - mask[0]
    expected[1, ..., :3] += blend[..., None] * (torch.tensor([7.,5.,5.])/255)
    assert torch.allclose(output,expected)
    assert masks["stages"][0]["id"] == key
    assert masks["stages"][0]["region_counts"] == [0,1,0]
    assert masks["stages"][0]["masks"]["blend"][1].equal(blend.byte()*255)
    cached = node.process(**inputs,settings=state)
    assert cached[1]["stages"][0]["state"] == "cached"
    assert cached[2]["stages"][0]["messages"] == masks["stages"][0]["messages"]
    selective = node.process_selective(inputs,state,key,"original","remask",None)
    assert torch.equal(selective[0],output)
    assert selective[2]["stages"][0]["id"] == key


def test_user_profile_retains_copy_sampling(tmp_path):
    from detailer_x import presets
    state = copy.deepcopy(config.DEFAULTS)
    key = add_pass(state,"hand",steps=17)
    profile = copy.deepcopy(state["preset"])
    profile.update(id="user-pass-test",label="Pass test")
    profile["values"][key] = dict(profile["values"]["hand"],steps=17)
    target = tmp_path / "disposable-presets.json"
    saved = presets.save(profile,0,target)
    assert presets.library(target)[saved["id"]]["values"][key]["steps"] == 17
    assert config.normalize(dict(state,preset=saved))["preset"]["values"][key]["steps"] == 17


@pytest.mark.parametrize("kind",config.ORDER)
def test_second_pass_dispatches_against_first_output(kind,monkeypatch):
    state = copy.deepcopy(config.DEFAULTS)
    for name in state["order"]:
        state[name]["enabled"] = False
    state[kind]["enabled"] = state["visible"][kind] = True
    key = add_pass(state,kind,enabled=True)
    visits = []

    def effect(image,settings):
        visits.append((image.clone(), settings))
        return image + 0.1

    def detail(image,settings,*args):
        return effect(image,settings),dx.empty_mask_debug(image,settings,{},"test")

    def finish(image,processor_type,settings,diagnostics):
        assert processor_type == kind
        return effect(image,settings)

    monkeypatch.setattr(processing,"cancelled",lambda:None)
    monkeypatch.setattr(dx,"asset_signatures",lambda s:{})
    monkeypatch.setattr(dx,"model_signature",lambda *args:None)
    monkeypatch.setattr(dx,"finish",finish)
    monkeypatch.setattr(processing,"upscale",effect)
    monkeypatch.setattr(processing,"dlss",effect)
    monkeypatch.setattr(processing,"detail",detail)
    if kind in config.DETAILERS:
        state[kind]["prompt"] = "First repair"
        state["passes"][key]["settings"]["prompt"] = "Second repair"
    dx.CACHE.clear()
    image = torch.zeros(1,8,8,3)
    final,bundle,masks = dx.DetailerX().process(None,None,None,[],[],image,state)
    assert len(visits) == 2
    assert torch.equal(visits[1][0],image + 0.1)
    assert torch.equal(final,image + 0.2)
    assert [item["id"] for item in bundle["stages"]] == [kind,key]
    if kind in config.DETAILERS:
        assert [settings["prompt"] for _,settings in visits] == ["First repair","Second repair"]
        assert [item["id"] for item in masks["stages"]] == [kind,key]
