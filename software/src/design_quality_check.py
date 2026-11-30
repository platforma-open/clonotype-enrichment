"""
Self-check for design mode's extra columns: `python3 design_quality_check.py`.
Two parts: the quality classes on a hand-made frame, then a whole run over a tiny design, which is
what catches a column being read off the wrong frame.
"""

import json
import sys
import tempfile
from pathlib import Path

import polars as pl

sys.path.insert(0, str(Path(__file__).resolve().parent))
import design_enrichment  # noqa: E402
import design_plots  # noqa: E402
from design_enrichment import quality  # noqa: E402


def structure_of(plan: dict) -> dict:
    """The plan as main.tpl.tengo's planStructure gives it to the enrichment step: no labels."""
    return {
        "positions": [{"id": p["id"], "samples": p["samples"]} for p in plan["positions"]],
        "comparisons": [{"id": c["id"], "num": c["num"], "den": c["den"]} for c in plan["comparisons"]],
        "scores": [
            {
                k: s[k]
                for k in ("id", "target", "controls", "steps", "path", "controlThresholds")
                if k in s
            }
            for s in plan["scores"]
        ],
    }


def check_run() -> None:
    """One library, one round, one end point: the columns must line up end to end."""
    plan = {
        "designId": "D",
        "designName": "check",
        "comparison": "panel-1",
        "positions": [
            {"id": "p1", "label": "lib", "name": "lib", "samples": ["s_lib"]},
            {"id": "p2", "label": "r1", "name": "r1", "samples": ["s_r1"]},
            {"id": "p3", "label": "ctrl", "name": "ctrl", "samples": ["s_ctrl"]},
            {"id": "p4", "label": "neg", "name": "neg", "samples": ["s_neg"]},
            # a merged fraction: what a preference comparison is measured against, and so a
            # position no single path holds
            {"id": "p5", "label": "a+b", "name": "a+b", "samples": ["s_lib", "s_r1"]},
        ],
        "comparisons": [
            {"id": "c1", "label": "r1 / lib", "group": "arm", "kind": "step", "num": "p2", "den": "p1"},
            # the background a score is measured against: a column, never a plotted row
            {"id": "c2", "label": "ctrl / lib", "group": "arm", "kind": "control", "num": "p3", "den": "p1"},
            # an ordinary step, but of an arm whose every end point is a control
            {"id": "c3", "label": "neg / lib", "group": "neg", "kind": "step", "num": "p4", "den": "p1"},
            # its denominator lies on no path, so only its numerator says where it is drawn
            {"id": "c4", "label": "arm: r1 vs a+b", "group": "arm", "kind": "preference",
             "num": "p2", "den": "p5"},
        ],
        "scores": [
            {
                "id": "s1",
                "label": "Overall Log2FC, arm",
                "arm": "arm",
                "group": "arm",
                "target": "c1",
                "controls": ["c2"],
                # the control's own end point holds a cutoff it never reaches, so it counts as
                # absent and the winner reads as specific
                "controlThresholds": {"c2": 99.0},
                "steps": ["c1"],
                "path": ["p1", "p2"],
                "end": '["s_r1"]',
                "endName": "arm · r1",
            }
        ],
        "arms": [
            {"split": "arm", "name": "arm", "role": "target", "score": "s1"},
            {"split": "neg", "name": "neg", "role": "control"},
            {"split": "arm2", "name": "arm2", "role": "target"},
        ],
        # two paths over the same positions: the one comparison belongs to both, as a step the
        # parallel lines share does
        "tracks": [
            {"label": "arm · a", "group": "arm", "positions": ["p1", "p2"]},
            {"label": "arm · b", "group": "arm", "positions": ["p1", "p2"]},
            # another arm's path: nothing of this arm's may be drawn under it
            {"label": "arm2 · a", "group": "arm2", "positions": ["p1"]},
        ],
    }
    rows = [("s_lib", "winner", 10.0), ("s_r1", "winner", 900.0), ("s_ctrl", "winner", 20.0),
            ("s_neg", "winner", 30.0),
            ("s_lib", "dud", 500.0), ("s_r1", "dud", 5.0), ("s_ctrl", "dud", 400.0),
            ("s_neg", "dud", 300.0)]
    with tempfile.TemporaryDirectory() as tmp:
        d = Path(tmp)
        pl.DataFrame(rows, schema=["sampleId", "elementId", "abundance"], orient="row").write_csv(
            d / "in.csv"
        )
        # The enrichment step is given the structural plan only. If it ever reads a label again
        # this raises a KeyError here, which is the point: labels must not reach it.
        (d / "structure.json").write_text(json.dumps(structure_of(plan)))
        (d / "plan.json").write_text(json.dumps(plan))
        argv = sys.argv
        sys.argv = [
            "design_enrichment.py",
            *("--input", str(d / "in.csv")),
            *("--plan", str(d / "structure.json")),
            *("--output", str(d / "out.csv")),
            *("--filtered_too_much", str(d / "ftm.txt")),
            *("--plot_data", str(d / "plot_data.csv")),
            *("--stats", str(d / "stats.json")),
        ]
        try:
            design_enrichment.main()
            sys.argv = [
                "design_plots.py",
                *("--plot_data", str(d / "plot_data.csv")),
                *("--plan", str(d / "plan.json")),
                *("--plot_freq", str(d / "freq.csv")),
                *("--plot_bubble", str(d / "bubble.csv")),
                *("--plot_control", str(d / "control.csv")),
            ]
            design_plots.main()
        finally:
            sys.argv = argv
        got = pl.read_csv(d / "out.csv")
        # The plot frames name their axes in pf-design-plots.lib.tengo; a column added or dropped
        # on one side only makes the import fail in the app, not here.
        bubble = pl.read_csv(d / "bubble.csv")
        control = pl.read_csv(d / "control.csv")

    assert set(got.columns) == {"elementId", "c1", "c2", "c3", "c4", "s1", "s1_max", "s1_ctrl",
                                "s1_spec", "s1_quality"}, got.columns
    # neither a control comparison nor a control arm's own steps are plotted, and the arm prefix
    # is dropped where what is left still tells this path's comparisons apart
    assert set(bubble["Comparison"]) == {"r1 / lib", "r1 vs a+b"}, bubble
    # a comparison against a merged fraction belongs to its own paths, never to every path
    assert "arm2 · a" not in set(bubble["Track"]), bubble
    assert set(control.columns) == {"elementId", "Score", "Track", "TargetEnrichment",
                                    "MaxNegControlEnrichment", "BindingSpecificity",
                                    "Frequency"}, control.columns
    # the control scatter facets by the path holding the end point, as the other plots do
    assert set(control["Track"]) == {"arm · a"}, control
    by_el = dict(control.select("elementId", "BindingSpecificity").iter_rows())
    assert by_el["winner"] == "Antigen-Specific", control
    assert set(bubble.columns) == {"elementId", "Comparison", "Track", "EnrichmentQuality",
                                   "Enrichment", "Frequency_Numerator"}, bubble.columns
    # the class comes off the score whose path ends where the track does
    assert set(bubble["EnrichmentQuality"]) == {"Stable Binder"}, bubble
    a, b = (bubble.filter(pl.col("Track") == t).drop("Track") for t in ("arm · a", "arm · b"))
    assert a.height > 0 and a.equals(b), bubble
    by = {r["elementId"]: r for r in got.iter_rows(named=True)}
    assert by["winner"]["s1"] > 0 > by["dud"]["s1"], by
    assert by["winner"]["s1_max"] == by["winner"]["c1"], by
    print("design run: OK")


def main() -> None:
    out = pl.DataFrame(
        {
            "elementId": ["stable", "rescuer", "parasite", "dud"],
            # the end point's own log2FC: steady riser, fell back, big but flat, nothing
            "target": [4.0, 0.1, -3.0, 0.0],
            "s1_max": [4.0, 3.0, -3.0, 0.0],
            "s1_freq": [0.01, 0.01, 0.90, 0.01],
            "ctrl": [0.0, 0.0, 0.0, 0.0],
        }
    )
    s = {"id": "s1", "target": "target", "controls": []}
    got = dict(
        out.with_columns(quality(out, s, 2.0)).select("elementId", "s1_quality").iter_rows()
    )
    assert got == {
        "stable": "Stable Binder",
        "rescuer": "Rescuer",
        "parasite": "Parasite",
        "dud": "Weak Binder",
    }, got

    # With a control, the specificity class overrides, as classic mode overrides: a sequence its
    # controls explain, or that never rose, is a Non Binder whatever its own numbers did.
    s["controls"] = ["ctrl"]
    withSpec = out.with_columns(
        pl.Series("s1_spec", ["Antigen-Specific", "Not-Enriched", "Negative-Control",
                              "Not-Enriched"])
    )
    got = dict(
        withSpec.with_columns(quality(withSpec, s, 2.0))
        .select("elementId", "s1_quality")
        .iter_rows()
    )
    assert got["stable"] == "Stable Binder", got
    assert got["rescuer"] == got["parasite"] == got["dud"] == "Non Binder", got
    print("design quality: OK")
    check_run()


if __name__ == "__main__":
    main()
