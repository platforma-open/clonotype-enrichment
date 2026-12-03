import json
import os
import subprocess
import sys

import polars as pl

SRC = os.path.join(os.path.dirname(__file__), "..", "src")

# Two paths: each its own run, as classic draws its one run.
PLAN = {
    "positions": [{"id": f"p{i}", "label": f"S{i}", "name": f"R{i % 2}", "step": f"R{i % 2}",
                   "samples": [f"S{i}"]} for i in (1, 2, 3, 4)],
    "runs": [{"id": "r1", "positions": ["p1", "p2"]}, {"id": "r2", "positions": ["p3", "p4"]}],
    "scores": [
        {"id": "s1", "label": "Overall 1", "run": "r1", "controls": [], "path": ["p1", "p2"]},
        {"id": "s2", "label": "Overall 2", "run": "r2", "controls": [], "path": ["p3", "p4"]},
    ],
    "tracks": [{"label": "Path", "score": "s1"}, {"label": "Path (2)", "score": "s2"}],
}


def run(tmp_path, data: pl.DataFrame, top_n: int = 2):
    data.write_csv(tmp_path / "plot_data.csv")
    (tmp_path / "plan.json").write_text(json.dumps(PLAN))
    subprocess.run(
        [sys.executable, os.path.join(SRC, "design_plots.py"), "--plot_data", "plot_data.csv",
         "--plan", "plan.json", "--plot_freq", "freq.csv", "--plot_bubble", "bubble.csv",
         "--plot_control", "control.csv", "--top_n", str(top_n)],
        cwd=tmp_path, check=True)
    return pl.read_csv(tmp_path / "freq.csv"), pl.read_csv(tmp_path / "bubble.csv")


def frame(**cols):
    """e1, e2 kept by path 1 only; e3, e4 by path 2 only."""
    base = {
        "elementId": ["e1", "e2", "e3", "e4"],
        "s1_max": [9.0, 0.0, None, None], "s2_max": [None, None, 4.0, 3.0],
        "s1_quality": ["Stable Binder", "Weak Binder", None, None],
        "s2_quality": [None, None, "Stable Binder", "Rescuer"],
        "f_r1_p1": [0.1, 0.4, None, None], "f_r1_p2": [0.5, 0.2, None, None],
        "f_r2_p3": [None, None, 0.1, 0.1], "f_r2_p4": [None, None, 0.5, 0.4],
    }
    return pl.DataFrame({**base, **cols})


def test_each_path_draws_its_own_top_clones_even_below_the_cutoff(tmp_path):
    # classic's min_enrichment is 0: a clone that never rose is still among the top ones
    freq, _ = run(tmp_path, frame())
    tops = {t: sorted(set(freq.filter(pl.col("Track") == t)["elementId"]))
            for t in ("Path", "Path (2)")}
    assert tops == {"Path": ["e1", "e2"], "Path (2)": ["e3", "e4"]}
    # the baseline is 0 against itself, as classic's 'Enrichment vs baseline'
    base = freq.filter(pl.col("Condition") == "R1")
    assert base["EnrichmentVsBaseline"].to_list() == [0.0] * base.height


def test_the_bubble_plot_keeps_only_pairs_that_rose(tmp_path):
    _, bubble = run(tmp_path, frame())
    # e2 fell from p1 to p2, so classic draws nothing of it
    assert sorted(bubble["elementId"]) == ["e1", "e3", "e4"]
    assert (bubble["Enrichment"] > 0).all()
