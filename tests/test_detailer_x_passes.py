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
    assert (key in dx.all_detailers(saved)) == (kind in config.SAMPLING_DETAILERS)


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


@pytest.mark.parametrize("mode,dimensions,model_scale", [
    ("rescale", (7, 11), 1), ("rescale", (10, 16), 2), ("resize", (16, 16), 1),
])
def test_upscaler_strength_keeps_dimensions_and_alpha(monkeypatch, mode, dimensions, model_scale):
    source = torch.full((1, 7, 11, 4), 0.2)
    source[..., 3] = torch.linspace(0, 1, 11)
    calls = []

    def model(image, identifier):
        calls.append(identifier)
        return torch.full((1, 7 * model_scale, 11 * model_scale, 3), 0.8)

    monkeypatch.setattr(processing, "run_upscale_model", model)
    settings = dict(config.DEFAULTS["upscaler"], mode=mode,
                    rescale_factor=1.5 if model_scale == 2 else 1.0,
                    resize_width=16)
    settings.pop("upscale_strength")
    baseline = processing.upscale(source, dict(settings, upscale_strength=0))
    assert calls == []
    enhanced = processing.upscale(source, settings)
    blended = processing.upscale(source, dict(settings, upscale_strength=25))
    assert baseline.shape == enhanced.shape == blended.shape == (1, *dimensions, 4)
    assert torch.equal(blended[..., 3], baseline[..., 3]) and torch.equal(enhanced[..., 3], baseline[..., 3])
    assert torch.allclose(blended[..., :3], baseline[..., :3].lerp(enhanced[..., :3], 0.25))
    if dimensions == (7, 11):
        assert baseline is source
    assert len(calls) == 2


def test_upscaler_zero_skips_model_validation_and_legacy_strength_defaults():
    state = copy.deepcopy(config.DEFAULTS)
    for kind in state["order"]:
        state[kind]["enabled"] = False
    state["upscaler"].pop("upscale_strength")
    copy_id = add_pass(state, "upscaler")
    normalized = config.normalize(state)
    assert normalized["upscaler"]["upscale_strength"] == 100
    assert dx.stage_settings(normalized, copy_id)["upscale_strength"] == 100
    normalized["upscaler"].update(enabled=True, model="internal:upscale_models/missing-test.pth", upscale_strength=0)
    assert dx.asset_signatures(normalized) == {}
    normalized["upscaler"]["upscale_strength"] = 1
    with pytest.raises(ValueError, match="missing-test"):
        dx.asset_signatures(normalized)


def test_new_restoration_passes_migrate_before_sharpen():
    from detailer_x.advanced_config import RESTORATION_PASSES

    old = copy.deepcopy(config.DEFAULTS)
    for kind in RESTORATION_PASSES:
        old.pop(kind)
        old["visible"].pop(kind)
        old["order"].remove(kind)
    old["order"].remove("sharpen")
    old["order"].insert(2, "sharpen")
    saved = config.normalize(old)
    assert saved["order"][2:2 + len(RESTORATION_PASSES)] == list(RESTORATION_PASSES)
    assert [kind for kind in saved["order"] if kind not in RESTORATION_PASSES] == old["order"]
    assert all(not saved[kind]["enabled"] and not saved["visible"][kind] for kind in RESTORATION_PASSES)
    assert config.normalize(saved) == saved
    assert saved["deband_esrgan"]["restoration_strength"] == 20
    assert tuple(saved["fs_lf_smoother"][key] for key in (
        "restoration_strength", "separation_scale", "smoothing_radius", "tonal_threshold",
    )) == (55, 4, 40, 12)


@pytest.mark.parametrize("scale", [1, 2, 4])
def test_deband_esrgan_keeps_size_blend_and_alpha(monkeypatch, scale):
    from detailer_x.advanced_processing import deband_esrgan

    source = torch.full((2, 9, 13, 4), 0.2)
    source[..., 3] = torch.rand(2, 9, 13)
    selections = []

    def restore(image, identifier):
        selections.append(identifier)
        return torch.full((2, 9 * scale, 13 * scale, 3), 0.6)

    monkeypatch.setattr(processing, "run_upscale_model", restore)
    settings = dict(config.DEFAULTS["deband_esrgan"], model="comfy:upscale_models/alternate.pth")
    output = deband_esrgan(source, settings)
    assert output.shape == source.shape
    assert torch.allclose(output[..., :3], torch.full_like(source[..., :3], 0.28))
    assert torch.equal(output[..., 3], source[..., 3])
    assert regions.finish(source, "deband_esrgan", dict(settings, restoration_strength=0, apply_to="Skin")) is source
    assert selections == [settings["model"]]


def test_deband_cache_tracks_checkpoint_and_reports_missing_file(tmp_path, monkeypatch):
    state = copy.deepcopy(config.DEFAULTS)
    for name in state["order"]:
        state[name]["enabled"] = False
    settings = state["deband_esrgan"]
    settings["enabled"] = True
    model_path = tmp_path / settings["model"].rsplit("/", 1)[-1]
    monkeypatch.setattr(dx.assets, "ASSETS", tmp_path)
    model_path = tmp_path / "upscale_models" / model_path.name
    model_path.parent.mkdir()
    with pytest.raises(ValueError, match="openmodeldb.info/models/1x-Debandurh"):
        dx.asset_signatures(state)
    settings["restoration_strength"] = 0
    assert dx.asset_signatures(state) == {}
    settings["restoration_strength"] = 50
    model_path.write_bytes(b"first checkpoint fixture")
    before = dx.asset_signatures(state)["deband_esrgan"]
    model_path.write_bytes(b"replacement checkpoint fixture")
    assert dx.asset_signatures(state)["deband_esrgan"] != before


def test_fs_lf_smoother_preserves_fine_texture_chroma_and_hard_shadow(monkeypatch):
    from detailer_x.advanced_processing import process

    monkeypatch.setattr(processing, "cancelled", lambda: None)
    height, width = 120, 320
    clean = torch.linspace(0.32, 0.52, width)
    stepped = torch.round(clean * 48) / 48
    texture = (torch.arange(height) % 2 * 2 - 1).float().unsqueeze(1) * 0.006
    shadow = (torch.arange(width) >= 210).float() * -0.25
    luma = stepped + texture + shadow
    rgb = luma[..., None] + torch.tensor([0.06, 0.0, -0.05])
    source = torch.cat((rgb, torch.linspace(0, 1, width).expand(height, width)[..., None]), dim=-1)[None]
    settings = dict(config.DEFAULTS["fs_lf_smoother"], restoration_strength=100)
    result = process(source, "fs_lf_smoother", settings)
    assert torch.equal(result[..., 3], source[..., 3])
    assert torch.allclose(result[..., 0] - result[..., 2], source[..., 0] - source[..., 2], atol=1e-7)
    interior = slice(40, 170)
    ref = clean[interior]
    before = source[0, 20:100, interior, 1].mean(0)
    after = result[0, 20:100, interior, 1].mean(0)
    assert (after - ref).abs().mean() < (before - ref).abs().mean()
    assert torch.allclose(result[0, 56, interior, :3] - result[0, 57, interior, :3],
                          source[0, 56, interior, :3] - source[0, 57, interior, :3], atol=1e-6)
    assert (result[0, :, 209, 1] - result[0, :, 210, 1]).mean() > 0.24


@pytest.mark.parametrize("axis", ["vertical", "horizontal", "diagonal"])
def test_edge_centered_blend_balances_shadow_and_highlight_with_texture(axis):
    import numpy as np
    from detailer_x.advanced_processing import fs_edge_blend

    y, x = np.indices((128, 192), dtype=np.float32)
    distance = {"vertical": x - 95.5, "horizontal": y - 63.5,
                "diagonal": (x + y - 158.5) / np.sqrt(2)}[axis]
    base = 0.43 + 0.12 * np.tanh(distance / 3)
    texture = 0.008 * np.cos(x * np.pi + y * np.pi)
    rgb = (base + texture)[..., None] + np.array([0.045, 0, -0.035], dtype=np.float32)
    settings = config.DEFAULTS["fs_edge_blend"]
    out = fs_edge_blend(rgb, settings)
    correction = (out - rgb)[..., 1]
    assert abs(correction.sum(dtype=np.float64)) < 1e-4
    assert np.allclose(out[..., 0] - out[..., 2], rgb[..., 0] - rgb[..., 2], atol=1e-7)
    core = (x > 30) & (x < 160) & (y > 30) & (y < 100)
    assert correction[(distance < -1) & (distance > -9) & core].mean() > 0.006
    assert correction[(distance > 1) & (distance < 9) & core].mean() < -0.006
    assert np.array_equal(out[abs(distance) > 32], rgb[abs(distance) > 32])
    if axis == "vertical":
        assert np.allclose(out[51] - out[52], rgb[51] - rgb[52], atol=1e-6)

    half = (distance < -2).astype(np.float32)
    assert np.array_equal(fs_edge_blend(rgb, settings, half), rgb)
    feathered = np.where(distance < 0, 1, 0.25).astype(np.float32)
    paired = fs_edge_blend(rgb, settings, feathered)
    assert np.mean(abs(paired - rgb)) > 0
    assert abs((paired - rgb)[..., 1].sum(dtype=np.float64)) < 1e-4


def test_edge_centered_blend_skips_linear_ramps_and_protected_contrast():
    import numpy as np
    from detailer_x.advanced_processing import fs_edge_blend

    x = np.arange(180, dtype=np.float32)
    ramp = np.broadcast_to((0.2 + x * 0.002)[None, :, None], (96, 180, 3)).copy()
    settings = config.DEFAULTS["fs_edge_blend"]
    assert np.array_equal(fs_edge_blend(ramp, settings), ramp)
    strong = np.broadcast_to(np.where(x < 90, 0.15, 0.85)[None, :, None],
                             (96, 180, 3)).astype(np.float32)
    assert np.array_equal(fs_edge_blend(strong, settings), strong)


@pytest.mark.parametrize("kind", ["deband_esrgan", "fs_lf_smoother", "fs_edge_blend"])
def test_restoration_preserves_pixels_outside_region(monkeypatch, kind):
    import ultralytics
    from types import SimpleNamespace

    source = torch.empty(1, 32, 48, 4)
    source[..., :3] = torch.linspace(0.2, 0.45, 48).view(1, 1, 48, 1)
    source[..., 3] = 0.384
    if kind == "fs_edge_blend":
        source[..., 24:, :3] += 0.18
    mask = torch.zeros(1, 32, 48)
    mask[:, 8:24, 8:36] = 1

    class Detector:
        names = {0: "skin"}

        def __init__(self, path):
            pass

        def __call__(self, image, **kwargs):
            return [SimpleNamespace(masks=SimpleNamespace(data=mask))]

    monkeypatch.setattr(ultralytics, "YOLO", Detector)
    monkeypatch.setattr(processing, "cancelled", lambda: None)
    monkeypatch.setattr(processing, "run_upscale_model", lambda image, identifier: image[..., :3] + 0.1)
    settings = dict(config.DEFAULTS[kind], apply_to="Skin")
    if kind == "fs_edge_blend":
        settings.update(edge_blend_radius=8, separation_scale=2)
    diagnostics = {}
    result = regions.finish(source, kind, settings, diagnostics)
    assert torch.equal(result[mask == 0], source[mask == 0])
    assert torch.equal(result[..., 3], source[..., 3])
    assert torch.any(result[mask == 1] != source[mask == 1])
    assert torch.equal(diagnostics["blend"], mask.byte() * 255)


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
    result = regions.frame_mask(detect, frame, 0, region, 3, diagnostics, confidence=0.45, iou=0.55, grow=grow, detector_size=512)
    assert calls[0]["imgsz"] == 512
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

    def effect(image,settings,engine=None):
        assert engine == (kind if kind in config.SR else None)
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


def test_denoiser_migration_and_mask_settings():
    old = copy.deepcopy(config.DEFAULTS)
    del old["denoiser"], old["visible"]["denoiser"]
    old["order"].remove("denoiser")
    state = config.normalize(old)
    assert not state["visible"]["denoiser"] and not state["denoiser"]["enabled"]
    assert state["denoiser"]["apply_to"] == "Whole image"
    assert [name for name in state["order"] if name != "denoiser"] == old["order"]
    state["denoiser"]["region_masks"]["Face"]["detector_size"] = 512
    assert config.normalize(state)["denoiser"]["region_masks"]["Subject"]["detector_size"] == 640
    state["denoiser"]["apply_to"] = "Skin"
    with pytest.raises(ValueError, match="apply_to"):
        config.normalize(state)


@pytest.mark.parametrize("region", ["Whole image", "Face", "Subject", "Background"])
@pytest.mark.parametrize("noise", [False, True])
def test_denoiser_full_frame(monkeypatch, region, noise):
    from types import SimpleNamespace as NS
    from detailer_x.entry import compact_latest

    state = copy.deepcopy(config.DEFAULTS)
    for name in state["order"]:
        state[name]["enabled"] = False
    state["visible"]["denoiser"] = True
    settings = state["denoiser"]
    settings.update(enabled=True, apply_to=region, noise_mask=noise, noise_mask_feather=0,
                    tiled_encode=noise, tiled_decode=noise, blend_strength=50, cycle=2)
    image = torch.zeros(2, 17, 21, 4)
    image[..., 3] = torch.rand_like(image[..., 3])
    mask = torch.zeros(17, 21)
    mask[:, :10] = 1
    whole = region == "Whole image"
    selected = torch.ones_like(mask) if whole else 1 - mask if region == "Background" else mask
    predictions = iter([NS(masks=None), NS(masks=NS(data=mask[None]))])
    def load(selected_region):
        assert selected_region == region and not whole
        return lambda *a, **kw: [next(predictions)], 0, region
    def resolve(path, category):
        assert not whole and category == "ultralytics" and path == regions.region_detector(region)
        return path
    monkeypatch.setattr(dx.assets, "resolve", resolve)
    monkeypatch.setattr(dx.assets, "signature", lambda path: path)
    monkeypatch.setattr(regions, "load_region_detector", load)
    monkeypatch.setattr(processing, "cancelled", lambda: None)
    monkeypatch.setattr(dx, "model_signature", lambda *args: None)
    messages = []
    monkeypatch.setattr(dx, "status", lambda *args: messages.append(args[-1]))
    class Codec:
        def encode(self, vae, pixels, *tiles):
            assert tiles == ((512,) if noise else ())
            assert pixels.shape == (1, 24, 24, 3)
            return (dict(samples=pixels),)
        def decode(self, vae, latent, size):
            assert noise and size == 512
            return (latent["samples"],)
    monkeypatch.setitem(sys.modules, "nodes", NS(VAEEncode=Codec, VAEEncodeTiled=Codec, VAEDecodeTiled=Codec))
    monkeypatch.setitem(sys.modules, "comfy", NS(model_management=NS()))
    monkeypatch.setitem(sys.modules, "comfy.model_management", sys.modules["comfy"].model_management)
    seeds = []
    def sample(model, seed, s, pos, neg, latent):
        seeds.append(seed)
        assert ("noise_mask" in latent) == (noise and not whole)
        if "noise_mask" in latent:
            assert torch.equal(latent["noise_mask"][0, :17, :21], selected)
        return dict(latent, samples=torch.ones_like(latent["samples"]))
    monkeypatch.setattr(processing, "sample_crop", sample)
    inputs = dict(model=None, clip=None, vae=NS(decode=lambda pixels: pixels), positive=[], negative=[], image=image)
    node = dx.DetailerX()
    result = node.process(**inputs, settings=state)
    final = result[0]
    assert final.shape == image.shape and torch.equal(final[..., 3], image[..., 3])
    assert torch.equal(final[1, ..., 0], selected * .5)
    assert len(seeds) == (4 if whole else 2)
    if not whole:
        assert torch.equal(final[0], image[0]) and "skipped" in messages[-1]
    assert node.process(**inputs, settings=state)[1]["stages"][-1]["state"] == "cached"
    latest = compact_latest(result)
    settings["detail_only"] = True
    repeated = node.process_selective(inputs, state, "denoiser", "output", "reuse", latest)
    expected = processing.transfer_detail(final[1, ..., :3], torch.ones_like(final[1, ..., :3]), 3, 80)
    assert torch.allclose(repeated[0][1, ..., :3], final[1, ..., :3].lerp(expected, selected[..., None] * .6))


def test_denoiser_settings_with_previous_order():
    state = copy.deepcopy(config.DEFAULTS)
    state["visible"]["denoiser"] = True
    state["denoiser"].update(enabled=True, denoise=.23)
    state["order"].remove("denoiser")
    state["order"].reverse()
    saved = config.normalize(state)
    assert saved["denoiser"] == state["denoiser"]
    assert [key for key in saved["order"] if key != "denoiser"] == state["order"]
    assert config.normalize(saved) == saved
