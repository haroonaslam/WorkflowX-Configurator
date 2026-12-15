"""Local-first weights for the optional DetailerX restoration engines."""
import hashlib
import os
from functools import lru_cache
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen

from .assets import signature
from .progress import report
from .vendor.seedvr2.src.utils.constants import get_all_model_files, get_base_cache_dir
from .vendor.seedvr2.src.utils.registry import MODEL_REGISTRY, DEFAULT_VAE

REPO = "kandinskylab/Kandinsky-ImageSR-2.0"
REVISION = "124c46dec91d01085e2f13cb791bb8ca04ff5722"
FILES = ("model_index.json", "transformer/config.json", "vae/config.json",
         "transformer/diffusion_pytorch_model.safetensors", "vae/diffusion_pytorch_model.safetensors")


def check():
    from comfy.model_management import throw_exception_if_processing_interrupted
    throw_exception_if_processing_interrupted()


def inventory():
    local = get_all_model_files()
    items = []
    for name in sorted(set(MODEL_REGISTRY) | set(local)):
        info = MODEL_REGISTRY.get(name)
        if (info and info.category != "dit") or (not info and "vae" in name.lower()):
            continue
        title = name
        if info:
            title = " ".join(filter(None, (info.size, info.variant.title() if info.variant else "",
                                           info.precision.split("_e4")[0].upper())))
        installed = name in local and Path(local[name]).is_file()
        status = "Installed" if installed else "Download on first use"
        description = ("Uses the local checkpoint." if installed else
                       "Downloads this model on the first active run. Selecting it does not start a download.")
        if info:
            description += " " + ("3B uses less memory." if info.size == "3B" else "7B can recover finer detail.")
            if info.variant:
                description += " Sharp emphasizes edges and texture."
            if info.precision.startswith("Q"):
                description += " Quantized weights reduce memory use."
        items.append(dict(id=name, title=title, label=f"{title} · {status} · {name}",
                          description=description, installed=installed))
    return items


def bundle():
    from huggingface_hub.constants import HF_HUB_CACHE
    return Path(HF_HUB_CACHE) / ("models--" + REPO.replace("/", "--")) / "snapshots" / REVISION


def model_signature(kind, settings):
    if kind == "kandinsky":
        paths = [bundle() / f for f in FILES]
    else:
        local = get_all_model_files()
        paths = [Path(local.get(f, Path(get_base_cache_dir()) / f)) for f in (settings["seedvr_model"], DEFAULT_VAE)]
    return [signature(p) if p.is_file() else (str(p), "missing") for p in paths]


@lru_cache(maxsize=64)
def checksum(path, size, mtime):
    digest = hashlib.sha256()
    with open(path, "rb") as stream:
        while chunk := stream.read(8 << 20):
            check()
            digest.update(chunk)
    return digest.hexdigest()


def ensure_kandinsky():
    from huggingface_hub import hf_hub_download
    root = bundle()
    for name in FILES:
        check()
        path = root / name
        if not path.is_file():
            report(f"Downloading {name}")
            try:
                hf_hub_download(REPO, name, revision=REVISION)
            except Exception as exc:
                raise RuntimeError(f"Kandinsky requires {REPO}/{name} in {root}: {exc}") from exc
        expected = {
            FILES[3]: "ec04f8d456b197bb0281d0ea7bb263f096d4ba3899233fa5c2ff8aceea8796af",
            FILES[4]: "f5b59a26851551b67ae1fe58d32e76486e1e812def4696a4bea97f16604d40a3",
        }
        if not path.stat().st_size or (name in expected and checksum(*signature(path)) != expected[name]):
            raise ValueError(f"Invalid Kandinsky weight {path}. Move it aside and retry.")
    return root


def ensure_seed(name):
    from filelock import FileLock
    local = get_all_model_files()
    info = MODEL_REGISTRY.get(name)
    if name not in local and info is None:
        raise ValueError(f"SeedVR2 model {name} unavailable. Install it in {get_base_cache_dir()} or select another.")
    path = Path(local[name]) if name in local else Path(get_base_cache_dir()) / name
    if not path.is_file():
        from huggingface_hub.constants import HF_HUB_OFFLINE
        if HF_HUB_OFFLINE:
            raise FileNotFoundError(f"Offline mode: install {name} in {path.parent}")
        path.parent.mkdir(parents=True, exist_ok=True)
        with FileLock(str(path) + ".lock", timeout=1800):
            if not path.is_file():
                check()
                report(f"Downloading {name}")
                tmp = None
                try:
                    with urlopen(f"https://huggingface.co/{info.repo}/resolve/main/{name}", timeout=90) as src, \
                            NamedTemporaryFile(dir=path.parent, delete=False, suffix=".partial") as out:
                        tmp = Path(out.name)
                        while chunk := src.read(8 << 20):
                            check()
                            out.write(chunk)
                            if out.tell() % (128 << 20) == 0:
                                report(f"Downloading {name} · {out.tell() >> 20} MiB")
                    if checksum(*signature(tmp)) != info.sha256:
                        raise ValueError(f"SeedVR2 checksum mismatch downloading {name}")
                    check()
                    if os.name == "nt":
                        tmp.rename(path)  # Windows rename refuses to overwrite another writer.
                    else:
                        os.link(tmp, path)
                except OSError as exc:
                    raise RuntimeError(f"SeedVR2 download failed. Install {info.repo}/{name} at {path}: {exc}") from exc
                finally:
                    if tmp:
                        tmp.unlink(missing_ok=True)
    if info and checksum(*signature(path)) != info.sha256:
        raise ValueError(f"SeedVR2 checksum mismatch at {path}. Move the file aside and retry.")
    return path
