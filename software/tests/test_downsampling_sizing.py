"""The optional sizing report counts elements, independently of sample density."""

import json
import subprocess
import sys
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[1] / "src" / "downsampling.py"


@pytest.mark.parametrize("rows, expected", [("", 0), ("a,x,3\nb,x,1\nb,y,2\n", 2)])
def test_sizing_report(tmp_path, rows, expected):
    (tmp_path / "input.csv").write_text("sampleId,elementId,abundance\n" + rows)
    (tmp_path / "downsampling.json").write_text('{"type": "none"}')
    cmd = [sys.executable, str(SCRIPT)]
    subprocess.run(cmd, cwd=tmp_path, check=True)
    original = (tmp_path / "result.csv").read_bytes()
    report = tmp_path / "sizing.json"
    assert not report.exists()
    subprocess.run(cmd + ["--sizing"], cwd=tmp_path, check=True)
    assert json.loads(report.read_text()) == {"elements": expected}
    assert (tmp_path / "result.csv").read_bytes() == original
