import json
import os
import subprocess
import sys

SRC = os.path.join(os.path.dirname(__file__), "..", "src")

# One track of three rounds, one end point, no control.
PLAN = {
    "positions": [
        {"id": f"p{i}", "label": f"R{i}", "name": f"R{i}", "step": f"R{i}", "samples": [s]}
        for i, s in ((1, "A"), (2, "B"), (3, "C"))
    ],
    "comparisons": [
        {"id": "c1", "num": "p2", "den": "p1", "label": "R2 vs R1", "group": "T", "kind": "step"},
        {"id": "c2", "num": "p3", "den": "p1", "label": "R3 vs R1", "group": "T", "kind": "step"},
    ],
    "scores": [
        {"id": "s1", "label": "Overall Log2FC, T", "arm": "a1", "group": "T", "target": "c2",
         "controls": [], "steps": ["c1", "c2"], "path": ["p1", "p2", "p3"], "end": "C", "endName": "T R3"}
    ],
    "arms": [{"split": "a1", "name": "T", "role": "target", "score": "s1"}],
    "tracks": [{"label": "T", "group": "T", "positions": ["p1", "p2", "p3"]}],
}


def run(tmp_path, counts):
    """Runs design_enrichment.py and design_plots.py as the workflow does, min abundance 100."""
    (tmp_path / "plan.json").write_text(json.dumps(PLAN))
    rows = [f"{s},{e},{n}" for (s, e), n in counts.items()]
    (tmp_path / "input.csv").write_text("sampleId,elementId,abundance\n" + "\n".join(rows) + "\n")
    for cmd in (
        ["design_enrichment.py", "--input", "input.csv", "--plan", "plan.json",
         "--output", "out.csv", "--filtered_too_much", "ftm.txt", "--pseudo_count", "1",
         "--plot_data", "plot_data.csv", "--stats", "stats.json", "--enrichment_threshold", "2",
         "--control_threshold", "1", "--min_abundance", "100"],
        ["design_plots.py", "--plot_data", "plot_data.csv", "--plan", "plan.json",
         "--plot_freq", "freq.csv", "--plot_bubble", "bubble.csv", "--plot_control", "control.csv",
         "--enrichment_threshold", "2", "--control_threshold", "1"],
    ):
        subprocess.run([sys.executable, os.path.join(SRC, cmd[0]), *cmd[1:]], cwd=tmp_path, check=True)
    return (tmp_path / "ftm.txt").read_text()


def test_every_clone_filtered_out_still_finishes(tmp_path):
    counts = {("A", "e1"): 10, ("B", "e1"): 20, ("C", "e1"): 40, ("A", "e2"): 5, ("C", "e2"): 1}
    assert run(tmp_path, counts) == "true"


def test_a_clone_left_after_filtering(tmp_path):
    counts = {("A", "e1"): 10, ("B", "e1"): 200, ("C", "e1"): 400, ("A", "e2"): 5, ("C", "e2"): 1}
    assert run(tmp_path, counts) == "false"
