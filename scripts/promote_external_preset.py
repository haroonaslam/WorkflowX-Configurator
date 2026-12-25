"""Copy one selected PromptX profile library into the tracked WorkflowX defaults."""

import argparse
import json
import os
import tempfile
from pathlib import Path
from uuid import UUID


def promote(source, defaults):
    data = json.loads(source.read_text(encoding="utf-8"))
    ident = str(UUID(data["id"]))
    if (source.name != ident + ".json" or data.get("version") != 1
            or not isinstance(data.get("entries"), list) or type(data.get("revision")) is not int):
        raise ValueError("Expected a PromptX preset library named with its file ID.")
    destination = defaults / source.name
    if destination.exists():
        old = json.loads(destination.read_text(encoding="utf-8"))
        if dict(data, revision=old["revision"]) == old:
            return destination
        data["revision"] = max(data["revision"], old["revision"] + 1)
    with tempfile.NamedTemporaryFile(dir=defaults, delete=False) as temp:
        path = Path(temp.name)
    try:
        path.write_bytes((json.dumps(data, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
        os.replace(path, destination)
    finally:
        path.unlink(missing_ok=True)
    return destination


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    args = parser.parse_args()
    print(promote(args.source, Path(__file__).resolve().parents[1] / "presets" / "prompt_externals"))
