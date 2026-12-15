import hashlib
import io
from pathlib import Path
import sys

import pytest
import torch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import detailer_x as dx
from detailer_x import config, processing, sr, sr_assets


def test_opt_in_and_migration():
    old = [k for k in config.ORDER if k not in config.SR][::-1]
    state = config.normalize(dict(version=8, order=old))
    assert [k for k in state["order"] if k not in config.SR] == old
    for k in config.SR:
        assert not state["visible"][k] and not state[k]["enabled"]
        assert state[k]["rescale_factor"] == 1 and state[k]["upscale_strength"] == 100
    assert config.normalize(state) == state
    with pytest.raises(ValueError):
        config.normalize({"seedvr2": {"seedvr_model": "../test.gguf"}})
    with pytest.raises(ValueError):
        config.normalize({"kandinsky": {"creativity": 9}})


@pytest.mark.parametrize("factor,expected", [(.75,1),(1,1),(1.5,2),(2,2),(2.5,4),(3,4),(4,4),(5,4)])
def test_native(factor, expected):
    assert sr.native_scale(80, 60, int(80*factor), int(60*factor)) == expected


@pytest.mark.parametrize("kind", config.SR)
@pytest.mark.parametrize("strength", [0, 25, 50, 75, 100])
def test_strength_resize_batch_alpha(monkeypatch, kind, strength):
    src = torch.zeros(2,8,16,4)
    src[1,...,3] = 1
    settings = dict(config.DEFAULTS[kind], mode="resize", resize_width=21, upscale_strength=strength)
    def engine(rgb, cfg, w, h):
        assert strength and (w, h) == (24,16) and rgb.shape[-1] == 3
        return torch.ones_like(rgb)
    monkeypatch.setattr(sr,kind,engine)
    out = processing.upscale(src,settings,kind)
    assert out.shape == (2,16,24,4)
    assert (out[...,:3] == strength/100).all()
    assert out[0,...,3].max()==0 and out[1,...,3].min()==1
    if strength==0:
        settings["mode"]="rescale"
        assert processing.upscale(src,settings,kind) is src


@pytest.mark.parametrize("kind",config.SR)
def test_selective_and_cache(monkeypatch, kind):
    s=config.normalize({})
    for k in s["order"]:
        s[k]["enabled"]=k==kind
    s["visible"][kind]=True
    calls=[]
    monkeypatch.setattr(dx,"status",lambda *a: None)
    monkeypatch.setattr(processing,"cancelled",lambda: None)
    monkeypatch.setattr(sr_assets,"model_signature",lambda *a: "weights")
    def engine(image,settings,w,h):
        calls.append(kind)
        return image+0.1
    monkeypatch.setattr(sr,kind,engine)
    dx.CACHE.clear()
    src=torch.zeros(1,8,8,3)
    node=dx.DetailerX()
    for _ in range(2):
        final=node.process(None,None,None,None,None,src,s)[0]
    assert calls==[kind]
    for source,expected in [("original",0.1),("output",0.2)]:
        image=node.process_selective({"image":src},s,kind,source,None,{"final":final})[0]
        assert torch.allclose(image,torch.full_like(src,expected))
    s[kind]["upscale_strength"]=50
    assert node.process(None,None,None,None,None,src,s)[0].mean().item()==pytest.approx(0.05)
    assert len(calls)==4


def test_inventory_download_and_interruption(tmp_path,monkeypatch):
    import huggingface_hub.constants as constants
    monkeypatch.setattr(constants,"HF_HUB_OFFLINE",False)
    monkeypatch.setattr(sr_assets,"get_all_model_files",lambda:{})
    monkeypatch.setattr(sr_assets,"get_base_cache_dir",lambda:str(tmp_path))
    monkeypatch.setattr(sr_assets,"check",lambda:None)
    catalog=sr_assets.inventory()
    assert len(catalog)==10 and all(not i["installed"] for i in catalog)
    name=catalog[0]["id"]
    monkeypatch.setattr(sr_assets.MODEL_REGISTRY[name],"sha256",hashlib.sha256(b"valid").hexdigest())
    monkeypatch.setattr(sr_assets,"urlopen",lambda *a,**kw: io.BytesIO(b"broken"))
    with pytest.raises(ValueError,match="checksum"):
        sr_assets.ensure_seed(name)
    assert not (tmp_path/name).exists() and not list(tmp_path.glob("*.partial"))
    monkeypatch.setattr(sr_assets,"urlopen",lambda *a,**kw: io.BytesIO(b"valid"))
    path=sr_assets.ensure_seed(name)
    assert path.read_bytes()==b"valid"
    monkeypatch.setattr(constants,"HF_HUB_OFFLINE",True)
    assert sr_assets.ensure_seed(name)==path
    path.write_bytes(b"wrong")
    with pytest.raises(ValueError,match="checksum"):
        sr_assets.ensure_seed(name)
    assert path.read_bytes()==b"wrong"



def test_cancelled_download_leaves_no_checkpoint(tmp_path,monkeypatch):
    import huggingface_hub.constants as constants
    monkeypatch.setattr(constants,"HF_HUB_OFFLINE",False)
    monkeypatch.setattr(sr_assets,"get_base_cache_dir",lambda:str(tmp_path))
    monkeypatch.setattr(sr_assets,"get_all_model_files",lambda:{})
    monkeypatch.setattr(sr_assets,"urlopen",lambda *a,**kw:io.BytesIO(b"partial"))
    checks=iter([False,True])
    def cancel():
        if next(checks):
            raise InterruptedError("interrupted")
    monkeypatch.setattr(sr_assets,"check",cancel)
    name=sr_assets.inventory()[0]["id"]
    with pytest.raises(RuntimeError,match="interrupted"):
        sr_assets.ensure_seed(name)
    assert not (tmp_path/name).exists() and not list(tmp_path.glob("*.partial"))


def test_package_includes_restoration_engines():
    import tomllib
    base=Path(dx.__file__).parent
    assert "-r detailer_x/requirements.txt" in (base.parent/"requirements.txt").read_text()
    deps=tomllib.loads((base.parent/"pyproject.toml").read_text())["project"]["dependencies"]
    declared=(base/"requirements.txt").read_text().split("# Bundled")[1].splitlines()[1:]
    assert all(d in deps for d in declared if d)
    for file in ("configs_3b/main.yaml","configs_7b/main.yaml","src/models/video_vae_v3/s8_c16_t4_inflation_sd3.yaml",
                 "pos_emb.pt","neg_emb.pt","LICENSE"):
        assert (base/"vendor/seedvr2"/file).stat().st_size
    assert (base/"vendor/kandinsky/LICENSE").exists()
