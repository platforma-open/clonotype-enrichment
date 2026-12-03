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
    "runs": [{"id": "r1", "track": ["p1", "p2", "p3"], "positions": ["p1", "p2", "p3"],
              "comparisons": [{"id": "c1", "num": "p2", "den": "p1"},
                              {"id": "c2", "num": "p3", "den": "p1"}]}],
    "comparisons": [
        {"id": "c1", "run": "r1", "num": "p2", "den": "p1", "label": "R2 vs R1", "group": "T"},
        {"id": "c2", "run": "r1", "num": "p3", "den": "p1", "label": "R3 vs R1", "group": "T"},
    ],
    "scores": [
        {"id": "s1", "label": "Overall Log2FC, T", "arm": "a1", "group": "T", "run": "r1",
         "target": "c2", "controls": [], "path": ["p1", "p2", "p3"], "end": "C", "endName": "T R3"}
    ],
    "arms": [{"split": "a1", "name": "T", "role": "target", "score": "s1"}],
    "tracks": [{"label": "T", "group": "T", "score": "s1", "positions": ["p1", "p2", "p3"]}],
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
         "--plot_freq", "freq.csv", "--plot_bubble", "bubble.csv", "--plot_control", "control.csv"],
    ):
        subprocess.run([sys.executable, os.path.join(SRC, cmd[0]), *cmd[1:]], cwd=tmp_path, check=True)
    return (tmp_path / "ftm.txt").read_text()


def test_every_clone_filtered_out_still_finishes(tmp_path):
    counts = {("A", "e1"): 10, ("B", "e1"): 20, ("C", "e1"): 40, ("A", "e2"): 5, ("C", "e2"): 1}
    assert run(tmp_path, counts) == "true"


def test_a_clone_left_after_filtering(tmp_path):
    counts = {("A", "e1"): 10, ("B", "e1"): 200, ("C", "e1"): 400, ("A", "e2"): 5, ("C", "e2"): 1}
    assert run(tmp_path, counts) == "false"


def test_a_control_with_no_baseline_counts_by_frequency(tmp_path):
    """One target step and a control sequenced once, ticked as a frequency control."""
    plan = {
        "positions": [{"id": f"p{i}", "samples": [s]} for i, s in ((1, "A"), (2, "B"), (3, "CTL"))],
        "runs": [{"id": "r1", "track": ["p1", "p2"], "positions": ["p1", "p2"],
                  "comparisons": [{"id": "c1", "num": "p2", "den": "p1"}]}],
        "scores": [{"id": "s1", "run": "r1", "target": "c1",
                    "controls": [{"track": ["p3"], "positions": ["p3"]}]}],
    }
    (tmp_path / "plan.json").write_text(json.dumps(plan))
    counts = {
        ("A", "rises"): 10, ("B", "rises"): 1000,
        ("A", "sticky"): 10, ("B", "sticky"): 1000, ("CTL", "sticky"): 500,
        ("A", "flat"): 100, ("B", "flat"): 100, ("CTL", "flat"): 500,
    }
    rows = [f"{s},{e},{n}" for (s, e), n in counts.items()]
    (tmp_path / "input.csv").write_text("sampleId,elementId,abundance\n" + "\n".join(rows) + "\n")
    subprocess.run(
        [sys.executable, os.path.join(SRC, "design_enrichment.py"), "--input", "input.csv",
         "--plan", "plan.json", "--output", "out.csv", "--filtered_too_much", "ftm.txt",
         "--control_frequency_threshold", "0.01"],
        cwd=tmp_path, check=True,
    )
    lines = (tmp_path / "out.csv").read_text().splitlines()
    header = lines[0].split(",")
    assert not any(h.startswith("_") for h in header)
    spec = {r.split(",")[0]: r.split(",")[header.index("s1_spec")] for r in lines[1:]}
    assert spec == {"rises": "Antigen-Specific", "sticky": "Non-Specific", "flat": "Negative-Control"}


def test_selected_rounds_apply_across_the_design(tmp_path):
    """A round picked in arm A also filters arm B's run, which does not hold it."""
    plan = {
        "positions": [{"id": f"p{i}", "samples": [s]}
                      for i, s in ((1, "LIB"), (2, "A1"), (3, "B1"))],
        "runs": [{"id": f"r{a}", "track": ["p1", p], "positions": ["p1", p],
                  "comparisons": [{"id": f"c{a}", "num": p, "den": "p1"}]}
                 for a, p in (("a", "p2"), ("b", "p3"))],
        "scores": [{"id": f"s{a}", "run": f"r{a}", "target": f"c{a}", "controls": []}
                   for a in ("a", "b")],
    }
    (tmp_path / "plan.json").write_text(json.dumps(plan))
    counts = {("LIB", "kept"): 10, ("A1", "kept"): 50, ("B1", "kept"): 50,
              ("LIB", "gone"): 10, ("B1", "gone"): 50}
    rows = [f"{s},{e},{n}" for (s, e), n in counts.items()]
    (tmp_path / "input.csv").write_text("sampleId,elementId,abundance\n" + "\n".join(rows) + "\n")
    subprocess.run(
        [sys.executable, os.path.join(SRC, "design_enrichment.py"), "--input", "input.csv",
         "--plan", "plan.json", "--output", "out.csv", "--filtered_too_much", "ftm.txt",
         "--present_in_rounds", '["p2"]', "--present_in_rounds_logic", "AND"],
        cwd=tmp_path, check=True,
    )
    ids = [r.split(",")[0] for r in (tmp_path / "out.csv").read_text().splitlines()[1:]]
    assert ids == ["kept"]
