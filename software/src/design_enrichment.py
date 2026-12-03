"""Enrichment from an experiment design plan (draft).

Input:
  --input   CSV with sampleId, elementId and abundance (or downsampledAbundance,
            the output of downsampling.py)
  --plan    JSON written by the block model (see model/src/design.ts, type Plan), labels
            stripped by the workflow: positions (each a list of sample ids), runs and scores
Output:
  --output     CSV, one row per element: elementId, then one column per comparison id (c1, ...)
               and the columns of each score id (s1, s1_max, s1_ctrl, s1_spec, s1_quality)
  --plot_data  the same values plus every run's frequencies (f_<run>_<pid>), which
               design_plots.py turns into the plot frames
  --stats      JSON: min, max, mean, median and 75th percentile of each element's highest
               pairwise Log2FC, as enrichment_annotations.py reads classic's

Nothing here carries a label. The plan this step reads holds structure only, so renaming a
sample or a metadata value leaves its input untouched and the numbers are not recomputed;
design_plots.py is the step that knows what things are called.

Every run is one classic run (enrichment.py, hybrid_enrichment_analysis), and is computed with
classic's own functions. A run's track is the samples classic's target antigen would hold: the
arm's samples and the anchor, its library. The clone count, the totals and the rows are the
track's; the run's positions are its conditions, in order, and the filters read only those, except
the selected-rounds rule, which reads the rounds wherever they are in the design. A
control is classic's negative antigen: its own track, never filtered, the best of every ordered
pair of its conditions, or presence by frequency where it has one condition. Controls never
change a score; they decide Binding Specificity only.
"""

import argparse
import json
import math

import polars as pl

from enrichment import (
    _calculate_enrichments_vectorized,
    apply_clonotype_definition,
    filter_clonotypes_by_criteria,
    frequency_pivot,
)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True)
    ap.add_argument("--plan", required=True)
    ap.add_argument("--output", required=True)
    ap.add_argument("--filtered_too_much", required=True)
    ap.add_argument("--pseudo_count", type=float, default=1.0)
    ap.add_argument("--clonotype-definition", dest="clonotype_definition")
    ap.add_argument("--filter_single_sample", action="store_true")
    ap.add_argument("--filter_any_zero", action="store_true")
    ap.add_argument("--min_abundance", type=int, default=0)
    ap.add_argument("--min_frequency", type=float, default=0.0)
    ap.add_argument("--present_in_rounds", type=json.loads, default=None,
                    help="JSON list of position ids")
    ap.add_argument("--present_in_rounds_logic", default="OR")
    ap.add_argument("--plot_data")
    ap.add_argument("--stats")
    ap.add_argument("--enrichment_threshold", type=float, default=2.0)
    ap.add_argument("--control_threshold", type=float, default=1.0)
    # classic mode's cutoff for a control sequenced once (enrichment.py, PresentInNegControl)
    ap.add_argument("--control_frequency_threshold", type=float, default=0.01)
    args = ap.parse_args()

    with open(args.plan) as f:
        plan = json.load(f)
    aggregated = read_input(args, plan)
    # Reads per position, over every clone, as classic takes its totals per condition
    totals = dict(aggregated.group_by("condition").agg(pl.col("abundance").sum()).iter_rows())

    present = presence(aggregated, plan, args)
    frames = {}
    for run in plan["runs"]:
        frames[run["id"]] = classic_run(aggregated, totals, run, present, args)

    by_run = {run["id"]: run for run in plan["runs"]}
    score_frames = [score_columns(frames[s["run"]], by_run[s["run"]], s, aggregated, totals, args)
                    for s in plan["scores"]]

    with open(args.filtered_too_much, "w") as f:
        empty = all(frames[s["run"]].height == 0 for s in plan["scores"])
        f.write("true" if empty else "false")

    # One row per clone any run kept; a run's columns are empty where its filters removed it.
    run_cols = [
        frames[run["id"]].select(
            "elementId",
            *[pl.col(pair(c["num"], c["den"])).alias(c["id"]) for c in run["comparisons"]],
        )
        for run in plan["runs"]
    ]
    freq_cols = [
        frames[run["id"]].select(
            "elementId",
            *[pl.col(f"Frequency {p}").alias(f"f_{run['id']}_{p}") for p in run["positions"]],
        )
        for run in plan["runs"]
    ]
    res = outer(run_cols + score_frames + freq_cols)

    internal = [c for c in res.columns if c.endswith("_top") or c.startswith("f_")]
    out = res.drop(internal).sort("elementId")
    out.write_csv(args.output)
    if args.plot_data:
        res.drop([c for c in res.columns if c.endswith("_top")]).sort("elementId").write_csv(args.plot_data)
    if args.stats:
        tops = [f"{s['id']}_top" for s in plan["scores"]]
        highest = res.select(pl.max_horizontal(tops).alias("v")) if tops else pl.DataFrame({"v": []})
        write_stats(args.stats, highest["v"].drop_nulls())
    print(f"design enrichment: {res.height} elements, {len(plan['runs'])} runs, "
          f"{len(plan['scores'])} scores")


def read_input(args, plan: dict) -> pl.DataFrame:
    """Abundance per element and position, a position's count the sum over its samples."""
    data = pl.read_csv(args.input, infer_schema_length=0)
    value_col = "downsampledAbundance" if "downsampledAbundance" in data.columns else "abundance"
    data = (
        data.filter(pl.col(value_col).is_not_null() & (pl.col(value_col) != ""))
        .with_columns(pl.col(value_col).cast(pl.Float64).alias("abundance"))
        .select("sampleId", "elementId", "abundance")
    )
    # sample -> position (a sample may belong to several positions); the position is the condition
    mapping = pl.DataFrame(
        [(s, p["id"]) for p in plan["positions"] for s in p["samples"]],
        schema={"sampleId": pl.Utf8, "condition": pl.Utf8},
        orient="row",
    )
    data = data.join(mapping, on="sampleId", how="inner")
    if args.clonotype_definition:
        definition = pl.read_csv(args.clonotype_definition, infer_schema_length=0)
        data = apply_clonotype_definition(data, definition, "condition", "abundance")
    return data.group_by("elementId", "condition").agg(pl.col("abundance").sum())


def pair(num: str, den: str) -> str:
    """The column classic names a comparison by (enrichment.py, _calculate_enrichments_vectorized)."""
    return f"Enrichment {num} vs {den}"


def presence(aggregated: pl.DataFrame, plan: dict, args):
    """
    The clones that pass the selected-rounds rule, checked over the whole design. A run holds
    only its own positions, so classic's filter would drop the rounds picked in other arms.
    None when no rule applies.
    """
    ids = [p["id"] for p in plan["positions"]]
    rounds = [r for r in args.present_in_rounds or [] if r in ids]
    if not rounds:
        return None
    return filter_clonotypes_by_criteria(
        aggregated, ids, present_in_rounds=rounds,
        present_in_rounds_logic=args.present_in_rounds_logic,
    ).select("elementId").unique()


def classic_run(aggregated: pl.DataFrame, totals: dict, run: dict, present, args) -> pl.DataFrame:
    """
    One classic target run (enrichment.py:567-627): the clone count over the track before the
    filters, the filters on the run's conditions and the design-wide presence rule, then
    classic's frequencies, every ordered pair, MaxPositiveEnrichment and Overall Log2FC (last
    against first).
    """
    positions = run["positions"]
    track = aggregated.filter(pl.col("condition").is_in(run["track"]))
    n = track.select("elementId").n_unique()
    pc = args.pseudo_count
    filtered = filter_clonotypes_by_criteria(
        track, positions,
        filter_single_sample=args.filter_single_sample,
        filter_any_zero=args.filter_any_zero,
        min_abundance=args.min_abundance,
        min_frequency=args.min_frequency,
        total_reads_dict=totals,
        pseudo_count=pc,
        n_clonotypes=n,
    )
    if present is not None:
        filtered = filtered.join(present, on="elementId", how="semi")
    if filtered.height == 0:
        return empty_run(positions)
    pivot = frequency_pivot(filtered, positions, totals, n, pc)
    if len(positions) >= 2:
        first, last = pl.col(f"freq_{positions[0]}"), pl.col(f"freq_{positions[-1]}")
        pivot = pivot.with_columns(
            pl.when((last > 0) & (first > 0)).then((last / first).log(2)).otherwise(None)
            .alias("Overall Log2FC")
        )
    result = _calculate_enrichments_vectorized(pivot, positions)
    if "Overall Log2FC" in pivot.columns:
        result = result.join(pivot.select("elementId", "Overall Log2FC"), on="elementId", how="left")
    return result


def empty_run(positions: list) -> pl.DataFrame:
    """A run whose filters removed every clone: no rows, the columns its readers expect."""
    pairs = [pair(positions[i], positions[j]) for i in range(1, len(positions)) for j in range(i)]
    cols = (["elementId"] + [f"Frequency {p}" for p in positions] + pairs
            + ["MaxPositiveEnrichment", "Overall Log2FC"])
    return pl.DataFrame(schema={c: (pl.Utf8 if c == "elementId" else pl.Float64) for c in cols})


def control_values(aggregated: pl.DataFrame, totals: dict, control: dict, args) -> pl.DataFrame:
    """
    One negative control as classic reads a negative antigen (enrichment.py:648-728): its own
    track and clone count, never filtered, and only the conditions it has reads in. Several give
    the best of every ordered pair; one gives presence by frequency.
    """
    track = aggregated.filter(pl.col("condition").is_in(control["track"]))
    n = track.select("elementId").n_unique()
    pc = args.pseudo_count
    pivot = track.pivot(values="abundance", index="elementId", on="condition",
                        aggregate_function="sum").fill_null(0)
    available = [p for p in control["positions"] if p in pivot.columns]
    if len(available) > 1:
        pivot = pivot.select("elementId", *available).with_columns([
            ((pl.col(p) + pc) / (totals.get(p, 1) + n * pc)).alias(f"freq_{p}") for p in available
        ])
        best = _calculate_enrichments_vectorized(pivot, available)
        return best.select("elementId", pl.col("MaxPositiveEnrichment").alias("max"))
    if len(available) == 1:
        p = available[0]
        freq = (pl.col(p) + pc) / (totals.get(p, 1) + n * pc)
        return pivot.filter(freq >= args.control_frequency_threshold).select(
            "elementId", pl.lit(True).alias("present"))
    return pl.DataFrame(schema={"elementId": pl.Utf8})


def score_columns(run: pl.DataFrame, run_plan: dict, s: dict, aggregated, totals, args) -> pl.DataFrame:
    """
    One end point's columns, as classic computes them for its one target (enrichment.py:798-912):
    Overall Log2FC, MaxPositiveEnrichment, MaxNegControlEnrichment, Binding Specificity and
    Enrichment Quality, over the clones its run kept.
    """
    sid = s["id"]
    threshold = s.get("threshold", args.enrichment_threshold)
    pairs = [c for c in run.columns if c.startswith("Enrichment ")]
    freqs = [f"Frequency {p}" for p in run_plan["positions"]]
    frame = run.select(
        "elementId",
        pl.col("Overall Log2FC").alias(sid),
        (pl.col("MaxPositiveEnrichment") if "MaxPositiveEnrichment" in run.columns
         else pl.lit(None, pl.Float64)).alias(f"{sid}_max"),
        # each clone's highest pairwise Log2FC, as classic's highest_enrichment_clonotype holds it
        (pl.max_horizontal(pairs) if pairs else pl.lit(None, pl.Float64)).alias(f"{sid}_top"),
        pl.max_horizontal(freqs).alias("_max_freq"),
    )

    # Controls, joined onto the clones this run kept, as classic joins them (enrichment.py:798-813)
    maxes, present = [], []
    for i, control in enumerate(s.get("controls", [])):
        values = control_values(aggregated, totals, control, args)
        if "max" in values.columns:
            col = f"_c{i}"
            frame = frame.join(values.rename({"max": col}), on="elementId", how="left") \
                .with_columns(pl.col(col).fill_null(0))
            maxes.append((col, control.get("threshold", args.control_threshold)))
        elif "present" in values.columns:
            col = f"_p{i}"
            frame = frame.join(values.rename({"present": col}), on="elementId", how="left") \
                .with_columns(pl.col(col).fill_null(False))
            present.append(col)
    has_control = bool(s.get("controls"))
    frame = frame.with_columns(
        (pl.max_horizontal([pl.col(c) for c, _ in maxes]) if maxes
         else pl.lit(None, pl.Float64)).alias(f"{sid}_ctrl")
    )

    if has_control:
        # A control's own cutoff where its end point carries one, else the run's (classic has one)
        in_ctrl = pl.any_horizontal(
            [pl.col(c) >= cut for c, cut in maxes] + [pl.col(c) for c in present]
        ) if maxes or present else pl.lit(False)
        hit = pl.col(f"{sid}_max") >= threshold
        frame = frame.with_columns(
            pl.when(hit & ~in_ctrl).then(pl.lit("Antigen-Specific"))
            .when(hit & in_ctrl).then(pl.lit("Non-Specific"))
            .when(~hit & in_ctrl).then(pl.lit("Negative-Control"))
            .otherwise(pl.lit("Not-Enriched"))
            .alias(f"{sid}_spec")
        )

    frame = frame.with_columns(quality(frame, sid, threshold, has_control))
    return frame.drop(["_max_freq"] + [c for c, _ in maxes] + present)


def quality(frame: pl.DataFrame, sid: str, threshold: float, has_control: bool) -> pl.Expr:
    """
    Enrichment Quality, as classic computes it (enrichment.py:877-905): percentiles of the clones
    this run kept, then Non Binder over whatever its specificity calls unenriched or a control's.
    """
    mx, overall, fq = pl.col(f"{sid}_max"), pl.col(sid), pl.col("_max_freq")
    if frame.height == 0:
        return pl.lit(None, pl.Utf8).alias(f"{sid}_quality")
    q = lambda e, p: frame.select(e.fill_null(0).quantile(p)).item()
    high = max(threshold, q(mx, 0.75))
    stable = max(threshold, q(overall, 0.50))
    low, freq_cut = q(mx, 0.25), q(fq, 0.75)
    classes = (
        pl.when((mx >= high) & (overall >= stable)).then(pl.lit("Stable Binder"))
        .when((mx >= high) & (overall < stable)).then(pl.lit("Rescuer"))
        .when((mx < low) & (fq >= freq_cut)).then(pl.lit("Parasite"))
        .otherwise(pl.lit("Weak Binder"))
    )
    if has_control:
        classes = (
            pl.when(pl.col(f"{sid}_spec").is_in(["Negative-Control", "Not-Enriched"]))
            .then(pl.lit("Non Binder")).otherwise(classes)
        )
    return classes.alias(f"{sid}_quality")


def outer(frames: list) -> pl.DataFrame:
    """The frames side by side on elementId, every clone any of them holds."""
    res = None
    for f in frames:
        res = f if res is None else res.join(f, on="elementId", how="full", coalesce=True)
    return res if res is not None else pl.DataFrame(schema={"elementId": pl.Utf8})


def write_stats(path: str, v: pl.Series) -> None:
    """The figures enrichment_annotations.py writes, over each clone's highest pairwise Log2FC."""
    fmt = lambda x: "NaN" if x is None or (isinstance(x, float) and math.isnan(x)) else f"{x:.2f}"
    p75 = v.quantile(0.75) if len(v) else None
    with open(path, "w") as f:
        json.dump({
            "min": fmt(v.min() if len(v) else None),
            "max": fmt(v.max() if len(v) else None),
            "mean": fmt(v.mean() if len(v) else None),
            "median": fmt(v.median() if len(v) else None),
            "cutoff": fmt(None if p75 is None else (p75 if p75 > 1 else 1)),
        }, f)


if __name__ == "__main__":
    main()
