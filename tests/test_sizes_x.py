import itertools
import json
import pathlib
import subprocess
import sys


ROOT = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from sizes_x import resolve_size


def test_frontend_and_backend_agree_for_all_snap_steps():
    rows = [
        {"mp": 1, "ratio": "1:1"},
        {"mp": 4, "ratio": "3:4"},
        {"mp": 2.5, "ratio": "10:7"},
        {"mp": 16, "ratio": "21:9"},
        {"mp": 0.25, "ratio": "1:5000"},
        {"exact": True, "width": 992, "height": 1568},
    ]
    cases = [
        {"rows": rows, "selected": i, "snap": snap, "orientation": orientation, "batch": 3}
        for i, snap, orientation in itertools.product(range(len(rows)), [0, 8, 16, 32, 64], ["portrait", "landscape"])
    ]
    js = """
        import { readFileSync } from 'node:fs';
        import { dimensions, readState } from './web/js/sizes_x_state.mjs';
        const cases = JSON.parse(readFileSync(0, 'utf8'));
        console.log(JSON.stringify(cases.map(raw => {
            const state = readState(JSON.stringify(raw));
            return dimensions(state.rows[state.selected], state);
        })));
    """
    result = subprocess.run(
        ["node", "--input-type=module", "-e", js], cwd=ROOT, input=json.dumps(cases),
        text=True, capture_output=True, check=True,
    )
    for data, frontend in zip(cases, json.loads(result.stdout), strict=True):
        assert resolve_size(json.dumps(data)) == (*frontend, 3)
    assert resolve_size('{"rows":[{"mp":4,"ratio":"3:4"}],"snap":64}') == (1792, 2368, 1)
    assert resolve_size('{"rows":[{"mp":4}]}') == (2048, 2048, 1)
    assert resolve_size() == (1024, 1024, 1)
