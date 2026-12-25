import importlib.util
import json
import shutil
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4


ROOT = Path(__file__).resolve().parents[1]


def module_at(path):
    spec = importlib.util.spec_from_file_location(path.stem, path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


presets = module_at(ROOT / "workflowx_external_presets.py")
publisher = module_at(ROOT / "scripts/promote_external_preset.py")


class PresetDefaultTests(unittest.TestCase):
    def test_fresh_profiles_edits_updates_and_deletion(self):
        with tempfile.TemporaryDirectory() as folder:
            base = Path(folder)
            defaults = base / "defaults"
            shutil.copytree(presets._DEFAULTS, defaults)
            profile = base / str(uuid4())
            other = base / str(uuid4())
            with patch.object(presets, "_DEFAULTS", defaults):
                files = presets._list(profile)
                self.assertEqual(len(files), 7)
                self.assertEqual(sum(len(presets._load(profile / (f["id"] + ".json"))["entries"])
                                     for f in files), 70)
                path = profile / (files[0]["id"] + ".json")
                original = presets._load(path)
                edit = presets._save(profile, dict(original, name="My version"))
                bundled = defaults / path.name
                self.assertEqual(presets._read(bundled), original)
                bundled.write_text(json.dumps(dict(original, name="Updated default", revision=99)))
                self.assertEqual(presets._load(path), edit)
                self.assertEqual(presets._load(other / path.name)["name"], "Updated default")
                publisher.promote(path, defaults)
                self.assertEqual(presets._read(bundled)["revision"], 100)
                self.assertEqual(presets._read(bundled)["entries"], edit["entries"])
                for owner in (profile, other):
                    doc = presets._load(owner / path.name)
                    presets._delete(owner, doc["id"], doc["revision"])
                    self.assertNotIn(doc["id"], [f["id"] for f in presets._list(owner)])
                    with self.assertRaises(FileNotFoundError):
                        presets._load(owner / path.name)
                self.assertTrue(bundled.exists())


if __name__ == "__main__":
    unittest.main()
