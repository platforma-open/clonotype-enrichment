"""Plot data for design mode (draft): the step that knows what things are called.

Input:
  --plot_data  design_enrichment.py's wide frame: elementId, one column per comparison and
               score id, and one frequency column per position (f_<pid>)
  --plan       the plan as the model built it, labels included
Output, in the shapes enrichment.py gives the classic plots, with a path, comparison or score
in place of the condition where a design has several:
  --plot_freq     top clones' frequency along each track (path) of the plan
  --plot_bubble   top clones' enrichment in each comparison of the plan
  --plot_control  every clone's target vs highest control enrichment, by score (scores with
                  controls only)

This runs apart from design_enrichment.py so that the labels live on this side of the
expensive work. Renaming a sample or a metadata value re-runs this step, which reads one
frame and writes three, and leaves the enrichment numbers alone.
"""

import argparse
import json

import polars as pl


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--plot_data", required=True)
    ap.add_argument("--plan", required=True)
    ap.add_argument("--plot_freq", required=True)
    ap.add_argument("--plot_bubble", required=True)
    ap.add_argument("--plot_control", required=True)
    ap.add_argument("--enrichment_threshold", type=float, default=2.0)
    ap.add_argument("--control_threshold", type=float, default=1.0)
    ap.add_argument("--top_n", type=int, default=10)
    args = ap.parse_args()

    with open(args.plan) as f:
        plan = json.load(f)
    res = pl.read_csv(args.plot_data, infer_schema_length=None)
    # Types are not inferred from a file with no rows (a filter removed every clone) or a column
    # with no values; all but the id and the two class columns are numbers.
    res = res.with_columns(pl.exclude("elementId", "^.*_(quality|spec)$").cast(pl.Float64))
    write_plots(args, plan, res)
    print(f"design plots: {res.height} elements, {len(plan.get('tracks', []))} tracks, "
          f"{len(plan['comparisons'])} comparisons, {len(plan['scores'])} scores")


def write_plots(args, plan: dict, res: pl.DataFrame) -> None:
    """Plot data from the results: comparisons, scores and per-position frequencies (f_<pid>)."""
    # The frequency plot's x axis: the step without the piece it is of, so round 1 of every
    # parallel line lands on one tick instead of one tick per line. The piece names the facet.
    steps = {p["id"]: p.get("step") or p.get("name") or p["label"] for p in plan["positions"]}

    # Which arm a comparison, score, track or arm entry belongs to. Its display group repeats
    # across analyses (two unlabeled trajectories are both "path"); armId does not. Plans written
    # before armId existed fall back to the display group.
    def arm_of(x: dict) -> str:
        return x.get("armId") or x.get("group") or x.get("name") or x["arm"]

    # Top clones per arm, as enrichment.py picks them for the whole run: ranked by the best step
    # of the arm's end points, each judged against its own cutoff. An arm with no end point of its
    # own falls back to its comparisons and the run's cutoff.
    def top_of(arm: str) -> pl.DataFrame:
        scores = [s for s in plan["scores"] if arm_of(s) == arm]
        if scores:
            cols = [f"{s['id']}_max" for s in scores]
            over = pl.any_horizontal([
                pl.col(f"{s['id']}_max") >= s.get("threshold", args.enrichment_threshold)
                for s in scores
            ])
        else:
            cols = [c["id"] for c in plan["comparisons"] if arm_of(c) == arm]
            if not cols:
                return res.head(0)
            over = pl.max_horizontal([pl.col(c) for c in cols]) >= args.enrichment_threshold
        return (
            res.with_columns(pl.max_horizontal([pl.col(c) for c in cols]).alias("_rank"))
            .filter(over)
            .sort(["_rank", "elementId"], descending=[True, False])
            .head(args.top_n)
        )

    # The path a position belongs to, which is the facet every row about it is drawn in. Holding
    # the position rather than ending at it, because an arm with no line of its own puts several
    # end points on one path.
    def track_of(position: str) -> str | None:
        return next((t["label"] for t in plan.get("tracks", []) if position in t["positions"]), None)

    # The quality class a plotted row carries is the one of the end point its path leads to, asked
    # of the path: which end points lie on me. A path leading to several has no single class and
    # plots none rather than one of them.
    def score_on(track: dict) -> list[str]:
        return [f"{s['id']}_quality" for s in plan["scores"]
                if s["path"] and s["path"][-1] in track["positions"]]

    quality_of = {t["label"]: on[0] for t in plan.get("tracks", [])
                  if len(on := score_on(t)) == 1}

    def quality(label: str) -> pl.Expr:
        col = quality_of.get(label)
        return (pl.col(col) if col else pl.lit(None, dtype=pl.Utf8)).alias("EnrichmentQuality")

    parts = []
    for t in plan.get("tracks", []):
        top = top_of(arm_of(t))
        first = f"f_{t['positions'][0]}"
        for pid in t["positions"]:
            f = pl.col(f"f_{pid}")
            parts.append(top.select(
                "elementId",
                pl.lit(t["label"]).alias("Track"),
                # the path's order is declared on the axis (pf-design-plots.lib.tengo)
                pl.lit(steps[pid]).alias("Condition"),
                quality(t["label"]),
                f.alias("Frequency"),
                pl.when((f > 0) & (pl.col(first) > 0)).then((f / pl.col(first)).log(2))
                .otherwise(None).alias("EnrichmentVsBaseline"),
            ))
    frame(parts, {"elementId": pl.Utf8, "Track": pl.Utf8, "Condition": pl.Utf8,
                  "EnrichmentQuality": pl.Utf8, "Frequency": pl.Float64,
                  "EnrichmentVsBaseline": pl.Float64}
          ).write_csv(args.plot_freq)

    # What a control did is the background a score is measured against, not a result of its own.
    # Classic mode keeps it to the columns and the control scatter, and so does this. Two kinds
    # of it: a sibling fraction, which is a control comparison, and a whole arm whose end points
    # were all ticked as controls, whose comparisons are ordinary steps of that arm.
    control_arms = {arm_of(a) for a in plan.get("arms", []) if a["role"] == "control"}
    plotted = [c for c in plan["comparisons"]
               if c["kind"] != "control" and arm_of(c) not in control_arms]
    # Grouped by the same paths as the frequency plots. A comparison belongs to every path holding
    # both its ends, so a step the parallel lines share is drawn in each of them, as that step's
    # frequency is. Failing that, to the paths holding its numerator: a preference comparison is
    # measured against a merged fraction, which lies on no single path, but the fraction it is
    # about does. Failing that, to its own arm's paths, never to all of them.
    tracks = plan.get("tracks", [])

    def tracks_of(c: dict) -> list[str]:
        both = [t["label"] for t in tracks
                if c["num"] in t["positions"] and c["den"] in t["positions"]]
        num = [t["label"] for t in tracks if c["num"] in t["positions"]]
        arm = [t["label"] for t in tracks if arm_of(t) == arm_of(c)]
        return both or num or arm or [c["group"]]

    per_track: dict[str, list[dict]] = {}
    for c in plotted:
        for label in tracks_of(c):
            per_track.setdefault(label, []).append(c)

    parts = []
    tops = {a: top_of(a) for a in dict.fromkeys(arm_of(c) for c in plotted)}
    for label, drawn in per_track.items():
        # The arm prefix is redundant under a tab that already names the arm, but only the whole
        # label is unique: a trunk comparison and an arm's can name the same two rounds. Dropped
        # only where what is left still tells this path's comparisons apart.
        short = {c["id"]: c["label"].removeprefix(f"{c['group']}: ") for c in drawn}
        if len(set(short.values())) < len(drawn):
            short = {c["id"]: c["label"] for c in drawn}
        for c in drawn:
            parts.append(tops[arm_of(c)].select(
                "elementId",
                pl.lit(short[c["id"]]).alias("Comparison"),
                pl.lit(label).alias("Track"),
                quality(label),
                pl.col(c["id"]).alias("Enrichment"),
                pl.col(f"f_{c['num']}").alias("Frequency_Numerator"),
            ).filter(pl.col("Enrichment").is_not_null()))
    frame(parts, {"elementId": pl.Utf8, "Comparison": pl.Utf8, "Track": pl.Utf8,
                  "EnrichmentQuality": pl.Utf8, "Enrichment": pl.Float64,
                  "Frequency_Numerator": pl.Float64}
          ).write_csv(args.plot_bubble)

    # The control scatter reads the numbers and the class the enrichment step already worked out,
    # so this chart and the results table can never disagree about a sequence.
    num_of = {c["id"]: c["num"] for c in plan["comparisons"]}

    parts = []
    for s in plan["scores"]:
        if not s["controls"]:
            continue
        parts.append(res.select(
            "elementId",
            pl.lit(s["label"]).alias("Score"),
            pl.lit(track_of(s["path"][-1]) if s["path"] else None, dtype=pl.Utf8).alias("Track"),
            # the best step, which is the number the class was decided on and the one the column
            # is named for
            pl.col(f"{s['id']}_max").alias("TargetEnrichment"),
            pl.col(f"{s['id']}_ctrl").alias("MaxNegControlEnrichment"),
            pl.col(f"{s['id']}_spec").alias("BindingSpecificity"),
            pl.col(f"f_{num_of[s['target']]}").alias("Frequency"),
        ).filter(pl.col("TargetEnrichment").is_not_null()))
    frame(parts, {"elementId": pl.Utf8, "Score": pl.Utf8, "Track": pl.Utf8,
                  "TargetEnrichment": pl.Float64, "MaxNegControlEnrichment": pl.Float64,
                  "BindingSpecificity": pl.Utf8, "Frequency": pl.Float64}
          ).write_csv(args.plot_control)


def frame(parts: list, schema: dict) -> pl.DataFrame:
    """Concatenated parts, or an empty frame with the expected columns."""
    if not parts:
        return pl.DataFrame(schema=schema)
    return pl.concat(parts).cast(schema)


if __name__ == "__main__":
    main()
