"""Design mode against classic mode, number for number.

Each case runs classic's hybrid_enrichment_analysis and design_enrichment.py over the same reads,
laid out once as conditions and antigens and once as a design plan, and compares every column
the two share, clone by clone.
"""

import json
import os
import subprocess
import sys

import polars as pl
import pytest

SRC = os.path.join(os.path.dirname(__file__), "..", "src")
sys.path.insert(0, SRC)
from enrichment import hybrid_enrichment_analysis  # noqa: E402

LIB = "0 - Library"

# sample -> (condition, antigen) for classic; every clone's reads per sample
SAMPLES = {
    "lib": ("R0", "LIB"),
    "t1": ("R1", "T"), "t2": ("R2", "T"),
    # a target sample of a condition the run does not compare, as an unchosen sort fraction
    "tx": ("R9", "T"),
    "n1": ("R1", "N"), "n2": ("R2", "N"),
}
READS = {
    "rises":   {"lib": 10, "t1": 80, "t2": 900},
    "sticky":  {"lib": 10, "t1": 80, "t2": 900, "n1": 70, "n2": 800},
    "dips":    {"lib": 50, "t1": 5, "t2": 400, "n2": 3},
    "flat":    {"lib": 300, "t1": 300, "t2": 300, "n1": 300, "n2": 300},
    "fades":   {"lib": 500, "t1": 40, "t2": 2},
    "late":    {"t2": 60},
    "gate":    {"tx": 700},
    "ctrl":    {"n1": 400, "n2": 900},
    "rare":    {"lib": 1, "t1": 2, "t2": 3, "n1": 1},
}


def classic(tmp_path, *, library: bool, controls: list, ctrl_order: list, order: list,
            antigen: bool = True, **filters) -> pl.DataFrame:
    rows = [
        {"sampleId": s, "elementId": e, "abundance": n, "downsampledAbundance": n,
         "condition": SAMPLES[s][0], **({"antigen": SAMPLES[s][1]} if antigen else {})}
        for e, by in READS.items() for s, n in by.items()
    ]
    pl.DataFrame(rows).write_csv(tmp_path / "classic_in.csv")
    out = tmp_path / "classic_out.csv"
    hybrid_enrichment_analysis(
        str(tmp_path / "classic_in.csv"), order, str(out), str(tmp_path / "b.csv"),
        str(tmp_path / "t.csv"), pseudo_count=1.0, enrichment_threshold=2.0,
        control_threshold=1.0, single_control_frequency_threshold=0.01,
        control_enabled=bool(controls), negative_antigens=controls or None,
        control_conditions_order=ctrl_order or None, current_target="T" if antigen else None,
        sequenced_library_enabled=library, sequenced_library_antigen="LIB" if library else None,
        filter_clonotypes=bool(filters), min_enrichment=0, **filters,
    )
    return pl.read_csv(out, infer_schema_length=None)


def design(tmp_path, plan: dict, *filter_args) -> pl.DataFrame:
    rows = [f"{s},{e},{n}" for e, by in READS.items() for s, n in by.items()]
    (tmp_path / "in.csv").write_text("sampleId,elementId,abundance\n" + "\n".join(rows) + "\n")
    (tmp_path / "plan.json").write_text(json.dumps(plan))
    subprocess.run(
        [sys.executable, os.path.join(SRC, "design_enrichment.py"), "--input", "in.csv",
         "--plan", "plan.json", "--output", "out.csv", "--filtered_too_much", "ftm.txt",
         "--pseudo_count", "1", "--enrichment_threshold", "2", "--control_threshold", "1",
         "--control_frequency_threshold", "0.01", *filter_args],
        cwd=tmp_path, check=True,
    )
    return pl.read_csv(tmp_path / "out.csv", infer_schema_length=None)


def positions(*samples):
    return [{"id": s, "samples": [s]} for s in samples]


def same(c: pl.DataFrame, d: pl.DataFrame, pairs: dict) -> None:
    """Every classic column against its design column, for the same clones."""
    assert sorted(c["elementId"]) == sorted(d["elementId"])
    both = c.join(d, on="elementId", suffix="_design")
    for classic_col, design_col in pairs.items():
        for row in both.select("elementId", classic_col, design_col).iter_rows():
            e, want, got = row
            if isinstance(want, float) or isinstance(got, float):
                assert want is not None and got is not None and got == pytest.approx(want), \
                    (e, classic_col, want, got)
            else:
                assert want == got, (e, classic_col, want, got)


# A panel: the library as anchor, a target arm and a control arm, as classic's antigens.
PANEL = {
    "positions": positions("lib", "t1", "t2", "tx", "n1", "n2"),
    "runs": [{"id": "r1", "track": ["lib", "t1", "t2", "tx"], "positions": ["lib", "t1", "t2"],
              "comparisons": [{"id": "c1", "num": "t1", "den": "lib"},
                              {"id": "c2", "num": "t2", "den": "lib"}]}],
    "scores": [{"id": "s1", "run": "r1", "target": "c2",
                "controls": [{"track": ["lib", "n1", "n2"], "positions": ["lib", "n1", "n2"]}]}],
}
PANEL_COLUMNS = {
    "Overall Log2FC": "s1", "MaxPositiveEnrichment": "s1_max",
    "MaxNegControlEnrichment": "s1_ctrl", "Binding Specificity": "s1_spec",
    "EnrichmentQuality": "s1_quality",
    f"Enrichment R1 vs {LIB}": "c1", f"Enrichment R2 vs {LIB}": "c2",
}


def test_a_panel_is_classic_with_a_library_and_a_negative_antigen(tmp_path):
    c = classic(tmp_path, library=True, controls=["N"], ctrl_order=["R1", "R2"], order=["R1", "R2"])
    same(c, design(tmp_path, PANEL), PANEL_COLUMNS)


@pytest.mark.parametrize("filters,args", [
    ({"min_abundance": 50}, ["--min_abundance", "50"]),
    ({"filter_single_sample": True}, ["--filter_single_sample"]),
    ({"filter_any_zero": True}, ["--filter_any_zero"]),
    ({"min_frequency": 0.05}, ["--min_frequency", "0.05"]),
    ({"present_in_rounds": [LIB], "present_in_rounds_logic": "OR"},
     ["--present_in_rounds", '["lib"]', "--present_in_rounds_logic", "OR"]),
])
def test_the_filters_read_the_target_run_only(tmp_path, filters, args):
    c = classic(tmp_path, library=True, controls=["N"], ctrl_order=["R1", "R2"],
                order=["R1", "R2"], **filters)
    same(c, design(tmp_path, PANEL, *args), PANEL_COLUMNS)


def test_a_trajectory_alone_is_classic_without_antigens(tmp_path):
    global READS
    kept = READS
    # classic without an antigen column reads every sample it is given
    READS = {e: {s: n for s, n in by.items() if s in ("t1", "t2", "tx")} for e, by in kept.items()}
    READS = {e: by for e, by in READS.items() if by}
    try:
        c = classic(tmp_path, library=False, controls=[], ctrl_order=[], order=["R1", "R2"],
                    antigen=False)
        plan = {
            "positions": positions("t1", "t2", "tx"),
            "runs": [{"id": "r1", "track": ["t1", "t2", "tx"], "positions": ["t1", "t2"],
                      "comparisons": [{"id": "c1", "num": "t2", "den": "t1"}]}],
            "scores": [{"id": "s1", "run": "r1", "target": "c1", "controls": []}],
        }
        same(c, design(tmp_path, plan), {
            "Overall Log2FC": "s1", "MaxPositiveEnrichment": "s1_max",
            "EnrichmentQuality": "s1_quality", "Enrichment R2 vs R1": "c1",
        })
    finally:
        READS = kept


def test_a_control_with_one_condition_counts_by_frequency(tmp_path):
    # no library: the control antigen has one condition, which classic reads by frequency
    c = classic(tmp_path, library=False, controls=["N"], ctrl_order=["R1"], order=["R1", "R2"])
    plan = {
        "positions": positions("t1", "t2", "tx", "n1", "n2"),
        "runs": [{"id": "r1", "track": ["t1", "t2", "tx"], "positions": ["t1", "t2"],
                  "comparisons": [{"id": "c1", "num": "t2", "den": "t1"}]}],
        # the control's track is all its antigen's samples, as classic counts its clones
        "scores": [{"id": "s1", "run": "r1", "target": "c1",
                    "controls": [{"track": ["n1", "n2"], "positions": ["n1"]}]}],
    }
    same(c, design(tmp_path, plan), {
        "Overall Log2FC": "s1", "MaxPositiveEnrichment": "s1_max",
        "Binding Specificity": "s1_spec", "EnrichmentQuality": "s1_quality",
    })


def test_the_stats_are_classics(tmp_path):
    """The figures classic's Stats panel shows, read off its highest_enrichment_clonotype."""
    from enrichment_annotations import process_enrichment

    rows = [
        {"sampleId": s, "elementId": e, "abundance": n, "downsampledAbundance": n,
         "condition": SAMPLES[s][0], "antigen": SAMPLES[s][1]}
        for e, by in READS.items() for s, n in by.items()
    ]
    pl.DataFrame(rows).write_csv(tmp_path / "classic_in.csv")
    hybrid_enrichment_analysis(
        str(tmp_path / "classic_in.csv"), ["R1", "R2"], str(tmp_path / "c.csv"),
        str(tmp_path / "b.csv"), str(tmp_path / "t.csv"),
        highest_enrichment_csv=str(tmp_path / "highest.csv"), pseudo_count=1.0,
        control_enabled=True, negative_antigens=["N"], control_conditions_order=["R1", "R2"],
        current_target="T", sequenced_library_enabled=True, sequenced_library_antigen="LIB",
    )
    process_enrichment(str(tmp_path / "highest.csv"), str(tmp_path / "stats"))
    want = {k: (tmp_path / "stats" / f"enrichment_{f}.txt").read_text()
            for k, f in (("min", "min"), ("max", "max"), ("mean", "mean"),
                         ("median", "median"), ("cutoff", "75"))}
    design(tmp_path, PANEL, "--stats", "stats.json")
    assert json.loads((tmp_path / "stats.json").read_text()) == want


def test_the_plots_pick_and_draw_as_classic(tmp_path):
    """Top clones, their frequencies and the pairs that rose, against classic's plot files."""
    names = {"lib": LIB, "t1": "R1", "t2": "R2", "tx": "R9", "n1": "N1", "n2": "N2"}
    rows = [
        {"sampleId": s, "elementId": e, "abundance": n, "downsampledAbundance": n,
         "condition": SAMPLES[s][0], "antigen": SAMPLES[s][1]}
        for e, by in READS.items() for s, n in by.items()
    ]
    pl.DataFrame(rows).write_csv(tmp_path / "classic_in.csv")
    hybrid_enrichment_analysis(
        str(tmp_path / "classic_in.csv"), ["R1", "R2"], str(tmp_path / "c.csv"),
        str(tmp_path / "bubble.csv"), str(tmp_path / "top.csv"), top_n_bubble=3,
        top_n_enriched=3, min_enrichment=0, pseudo_count=1.0, control_enabled=True,
        negative_antigens=["N"], control_conditions_order=["R1", "R2"], current_target="T",
        sequenced_library_enabled=True, sequenced_library_antigen="LIB",
    )
    plan = {
        **PANEL,
        "positions": [{**p, "name": names[p["id"]], "label": names[p["id"]]}
                      for p in PANEL["positions"]],
        "scores": [{**PANEL["scores"][0], "label": "Overall"}],
        "tracks": [{"label": "T", "score": "s1"}],
    }
    design(tmp_path, plan, "--plot_data", "plot_data.csv")
    (tmp_path / "plan.json").write_text(json.dumps(plan))
    subprocess.run(
        [sys.executable, os.path.join(SRC, "design_plots.py"), "--plot_data", "plot_data.csv",
         "--plan", "plan.json", "--plot_freq", "d_freq.csv", "--plot_bubble", "d_bubble.csv",
         "--plot_control", "d_control.csv", "--top_n", "3"],
        cwd=tmp_path, check=True)

    def rounded(df, cols):
        return sorted(tuple(round(v, 9) if isinstance(v, float) else v for v in r)
                      for r in df.select(cols).iter_rows())

    cb = pl.read_csv(tmp_path / "bubble.csv").with_columns(
        (pl.col("Numerator") + " vs " + pl.col("Denominator")).alias("Comparison"))
    db = pl.read_csv(tmp_path / "d_bubble.csv")
    cols = ["elementId", "Comparison", "Enrichment", "Frequency_Numerator"]
    assert rounded(db, cols) == rounded(cb, cols)

    ct = pl.read_csv(tmp_path / "top.csv").rename({"Enrichment vs baseline": "EnrichmentVsBaseline"})
    dt = pl.read_csv(tmp_path / "d_freq.csv")
    cols = ["elementId", "Condition", "Frequency", "EnrichmentVsBaseline"]
    assert rounded(dt, cols) == rounded(ct, cols)
