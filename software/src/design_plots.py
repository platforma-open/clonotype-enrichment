"""Plot data for design mode (draft): the step that knows what things are called.

Input:
  --plot_data  design_enrichment.py's wide frame: elementId, the comparison and score columns,
               and every run's frequencies (f_<run>_<pid>)
  --plan       the plan as the model built it, labels included
Output, in the shapes enrichment.py gives the classic plots, one path per end point in place
of classic's one run:
  --plot_freq     top clones' frequency along each path, and their enrichment vs its baseline
  --plot_bubble   top clones' enrichment in every ordered pair of each path's positions
  --plot_control  every clone's best step vs its controls' best, by score (scores with
                  controls only)

Each path is a classic run, so its plots are picked and drawn as classic picks and draws its one
run (enrichment.py, _create_top_enriched_data and _create_bubble_data): the top clones by
MaxPositiveEnrichment, then the frequencies, and the pairs that rose.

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
    # classic's top_n_bubble and top_n_enriched (enrichment.py)
    ap.add_argument("--top_n", type=int, default=10)
    # classic's min_enrichment, which its workflow leaves at the default
    ap.add_argument("--min_enrichment", type=float, default=0.0)
    args = ap.parse_args()

    with open(args.plan) as f:
        plan = json.load(f)
    res = pl.read_csv(args.plot_data, infer_schema_length=None)
    # Types are not inferred from a file with no rows (a filter removed every clone) or a column
    # with no values; all but the id and the two class columns are numbers.
    res = res.with_columns(pl.exclude("elementId", "^.*_(quality|spec)$").cast(pl.Float64))
    write_plots(args, plan, res)
    print(f"design plots: {res.height} elements, {len(plan['scores'])} paths")


def write_plots(args, plan: dict, res: pl.DataFrame) -> None:
    # The frequency plot's x axis: the step without the piece it is of, so round 1 of every
    # parallel line lands on one tick instead of one tick per line. The path names the facet.
    steps = {p["id"]: p.get("step") or p.get("name") or p["label"] for p in plan["positions"]}
    names = {p["id"]: p.get("name") or p["label"] for p in plan["positions"]}
    runs = {r["id"]: r for r in plan["runs"]}
    track_of = {t["score"]: t["label"] for t in plan.get("tracks", [])}

    def top(s: dict) -> pl.DataFrame:
        """The run's top clones, as classic picks them: MaxPositiveEnrichment, then elementId."""
        mx = pl.col(f"{s['id']}_max")
        return (res.filter(mx.is_not_null() & (mx >= args.min_enrichment))
                .sort([mx, pl.col("elementId")], descending=[True, False])
                .head(args.top_n))

    freq, bubble, control = [], [], []
    for s in plan["scores"]:
        run = runs[s["run"]]
        positions = run["positions"]
        label = track_of.get(s["id"], s["label"])
        f = lambda p: pl.col(f"f_{run['id']}_{p}")
        picked = top(s)
        quality = pl.col(f"{s['id']}_quality").alias("EnrichmentQuality")

        first = positions[0]
        for p in positions:
            # classic's 'Enrichment vs baseline': the condition against the first, 0 for the first
            vs = (pl.lit(0.0) if p == first else
                  pl.when((f(p) > 0) & (f(first) > 0)).then((f(p) / f(first)).log(2)).otherwise(None))
            freq.append(picked.select(
                "elementId", pl.lit(label).alias("Track"), pl.lit(steps[p]).alias("Condition"),
                quality, f(p).alias("Frequency"), vs.alias("EnrichmentVsBaseline"),
            ))

        # every ordered pair of the run, as classic's Enrichment columns, kept where it rose
        for i in range(1, len(positions)):
            for j in range(i):
                num, den = positions[i], positions[j]
                bubble.append(picked.select(
                    "elementId",
                    pl.lit(f"{names[num]} vs {names[den]}").alias("Comparison"),
                    pl.lit(label).alias("Track"), quality,
                    pl.when((f(num) > 0) & (f(den) > 0)).then((f(num) / f(den)).log(2))
                    .otherwise(None).alias("Enrichment"),
                    f(num).alias("Frequency_Numerator"),
                ).filter(pl.col("Enrichment") > 0))

        # The control scatter reads the numbers and the class the enrichment step already worked
        # out, so this chart and the results table can never disagree about a sequence.
        # classic draws it only for a control with more than one condition
        if any(len(c["positions"]) > 1 for c in s.get("controls", [])):
            control.append(res.select(
                "elementId",
                pl.lit(s["label"]).alias("Score"), pl.lit(label).alias("Track"),
                pl.col(f"{s['id']}_max").alias("TargetEnrichment"),
                pl.col(f"{s['id']}_ctrl").alias("MaxNegControlEnrichment"),
                pl.col(f"{s['id']}_spec").alias("BindingSpecificity"),
                # classic sizes a clone by its frequency in the last condition
                f(positions[-1]).alias("Frequency"),
            ).filter(pl.col("TargetEnrichment").is_not_null()))

    frame(freq, {"elementId": pl.Utf8, "Track": pl.Utf8, "Condition": pl.Utf8,
                 "EnrichmentQuality": pl.Utf8, "Frequency": pl.Float64,
                 "EnrichmentVsBaseline": pl.Float64}).write_csv(args.plot_freq)
    frame(bubble, {"elementId": pl.Utf8, "Comparison": pl.Utf8, "Track": pl.Utf8,
                   "EnrichmentQuality": pl.Utf8, "Enrichment": pl.Float64,
                   "Frequency_Numerator": pl.Float64}).write_csv(args.plot_bubble)
    frame(control, {"elementId": pl.Utf8, "Score": pl.Utf8, "Track": pl.Utf8,
                    "TargetEnrichment": pl.Float64, "MaxNegControlEnrichment": pl.Float64,
                    "BindingSpecificity": pl.Utf8, "Frequency": pl.Float64}
          ).write_csv(args.plot_control)


def frame(parts: list, schema: dict) -> pl.DataFrame:
    """Concatenated parts, or an empty frame with the expected columns."""
    if not parts:
        return pl.DataFrame(schema=schema)
    return pl.concat([p.cast(schema) for p in parts])


if __name__ == "__main__":
    main()
