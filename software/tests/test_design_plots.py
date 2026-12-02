import json
import os
import subprocess
import sys

import polars as pl

SRC = os.path.join(os.path.dirname(__file__), "..", "src")


def test_two_paths_sharing_a_display_group_keep_their_own_top_clones(tmp_path):
    # Two unlabeled trajectories: both arms display as "path", told apart only by armId.
    pos = [{"id": f"p{i}", "label": f"S{i}", "name": f"R{i % 2}", "step": f"R{i % 2}",
            "samples": [f"S{i}"]} for i in (1, 2, 3, 4)]
    plan = {
        "positions": pos,
        "comparisons": [
            {"id": "c1", "num": "p2", "den": "p1", "label": "R0 vs R1", "group": "path",
             "armId": "A", "kind": "step"},
            {"id": "c2", "num": "p4", "den": "p3", "label": "R0 vs R1", "group": "path",
             "armId": "B", "kind": "step"},
        ],
        "scores": [
            {"id": f"s{i}", "label": f"Overall {i}", "arm": "path", "group": "path", "armId": a,
             "target": f"c{i}", "controls": [], "path": p}
            for i, a, p in ((1, "A", ["p1", "p2"]), (2, "B", ["p3", "p4"]))
        ],
        "arms": [],
        "tracks": [
            {"label": "Path", "group": "path", "armId": "A", "positions": ["p1", "p2"]},
            {"label": "Path (2)", "group": "path", "armId": "B", "positions": ["p3", "p4"]},
        ],
    }
    # e1, e2 rise strongly on path A only; e3, e4 rise less, on path B only.
    data = pl.DataFrame({
        "elementId": ["e1", "e2", "e3", "e4"],
        "c1": [9.0, 8.0, None, None], "c2": [None, None, 4.0, 3.0],
        "s1_max": [9.0, 8.0, None, None], "s2_max": [None, None, 4.0, 3.0],
        "s1_quality": ["Stable Binder"] * 2 + [None] * 2,
        "s2_quality": [None] * 2 + ["Stable Binder"] * 2,
        "f_p1": [0.1] * 4, "f_p2": [0.5] * 4, "f_p3": [0.1] * 4, "f_p4": [0.5] * 4,
    })
    data.write_csv(tmp_path / "plot_data.csv")
    (tmp_path / "plan.json").write_text(json.dumps(plan))
    subprocess.run(
        [sys.executable, os.path.join(SRC, "design_plots.py"), "--plot_data", "plot_data.csv",
         "--plan", "plan.json", "--plot_freq", "freq.csv", "--plot_bubble", "bubble.csv",
         "--plot_control", "control.csv", "--top_n", "2"],
        cwd=tmp_path, check=True)
    freq = pl.read_csv(tmp_path / "freq.csv")
    tops = {t: sorted(set(freq.filter(pl.col("Track") == t)["elementId"]))
            for t in ("Path", "Path (2)")}
    assert tops == {"Path": ["e1", "e2"], "Path (2)": ["e3", "e4"]}
