"""Design mode against classic mode's rules: `python3 design_parity_check.py`.

Design mode is classic mode with several end points, a control end point selector and a cutoff per
end point. The rules themselves are classic's, so this checks them one at a time: the score is the
raw target as classic's Overall Log2FC is, the control decides a class and is never subtracted,
specificity is read off the best step, and Enrichment Quality is overridden exactly where classic
would override it.

Counts are chosen so every position holds the same total, which makes a comparison exactly
log2((count_num + pc) / (count_den + pc)). A filler clone absorbs the difference.
"""

import json
import sys
import tempfile
from math import log2
from pathlib import Path

import polars as pl

SRC = Path(__file__).resolve().parent
sys.path.insert(0, str(SRC))
import design_enrichment  # noqa: E402
import design_plots  # noqa: E402

POSITIONS = ["lib", "A", "B", "C1", "C2"]
PID = {name: f"p{i + 1}" for i, name in enumerate(POSITIONS)}

failures: list[str] = []
notes: list[str] = []


def check(name: str, got, want) -> None:
    if got == want:
        print(f"  ok   {name}")
    else:
        failures.append(f"{name}: got {got!r}, want {want!r}")
        print(f"  FAIL {name}: got {got!r}, want {want!r}")


def close(name: str, got: float | None, want: float, tol: float = 0.01) -> None:
    if got is not None and abs(got - want) <= tol:
        print(f"  ok   {name} ({got:.3f})")
    else:
        failures.append(f"{name}: got {got!r}, want {want:.3f}")
        print(f"  FAIL {name}: got {got!r}, want {want:.3f}")


def fc(num: float, den: float, pc: float = 1.0) -> float:
    """What a comparison must come to, given equal totals."""
    return log2((num + pc) / (den + pc))


def plan_of(thresholds=None, control_cuts=None) -> dict:
    """Two targets off one library, two control arms, both controls pooled into both scores."""
    thresholds = thresholds or {}
    end = {"A": '["s_A"]', "B": '["s_B"]'}
    scores = []
    for i, arm in enumerate(("A", "B"), start=1):
        s = {
            "id": f"s{i}",
            "label": f"Overall Log2FC, {arm}",
            "arm": arm,
            "group": arm,
            "target": "c1" if arm == "A" else "c2",
            "controls": ["c3", "c4"],
            "steps": ["c1" if arm == "A" else "c2"],
            "path": [PID["lib"], PID[arm]],
            "end": end[arm],
            "endName": arm,
        }
        if arm in thresholds:
            s["threshold"] = thresholds[arm]
        if control_cuts:
            s["controlThresholds"] = control_cuts
        scores.append(s)
    return {
        "designId": "D",
        "designName": "check",
        "comparison": "panel-1",
        "positions": [
            {"id": PID[n], "label": n, "name": n, "step": n, "samples": [f"s_{n}"]}
            for n in POSITIONS
        ],
        "comparisons": [
            {"id": "c1", "label": "A / lib", "group": "A", "kind": "step",
             "num": PID["A"], "den": PID["lib"]},
            {"id": "c2", "label": "B / lib", "group": "B", "kind": "step",
             "num": PID["B"], "den": PID["lib"]},
            {"id": "c3", "label": "C1 / lib", "group": "C1", "kind": "step",
             "num": PID["C1"], "den": PID["lib"]},
            {"id": "c4", "label": "C2 / lib", "group": "C2", "kind": "step",
             "num": PID["C2"], "den": PID["lib"]},
        ],
        "scores": scores,
        "arms": [
            {"split": "A", "name": "A", "role": "target", "score": "s1"},
            {"split": "B", "name": "B", "role": "target", "score": "s2"},
            {"split": "C1", "name": "C1", "role": "control"},
            {"split": "C2", "name": "C2", "role": "control"},
        ],
        "tracks": [
            {"label": "A", "group": "A", "positions": [PID["lib"], PID["A"]]},
            {"label": "B", "group": "B", "positions": [PID["lib"], PID["B"]]},
        ],
        "ends": [
            {"end": end["A"], "name": "A", "role": "target", "comparison": "panel-1"},
            {"end": end["B"], "name": "B", "role": "target", "comparison": "panel-1"},
        ],
    }


def structure_of(plan: dict) -> dict:
    """What main.tpl.tengo's planStructure hands the enrichment step: no labels."""
    scores = []
    for s in plan["scores"]:
        kept = {k: s[k] for k in ("id", "target", "controls", "steps", "path")}
        for optional in ("threshold", "controlThresholds"):
            if optional in s:
                kept[optional] = s[optional]
        scores.append(kept)
    return {
        "positions": [{"id": p["id"], "samples": p["samples"]} for p in plan["positions"]],
        "comparisons": [{k: c[k] for k in ("id", "num", "den")} for c in plan["comparisons"]],
        "scores": scores,
    }


def run(plan: dict, counts: dict[str, list[int]], pc: float = 1.0,
        enrichment_threshold: float = 2.0, control_threshold: float = 1.0,
        top_n: int = 10) -> dict[str, pl.DataFrame]:
    """One whole run: counts are per clone, in POSITIONS order, totals balanced by a filler."""
    totals = [sum(c[i] for c in counts.values()) for i in range(len(POSITIONS))]
    top = max(totals)
    rows = [(f"s_{n}", e, float(c[i])) for e, c in counts.items() for i, n in enumerate(POSITIONS)]
    rows += [(f"s_{n}", "filler", float(top - totals[i])) for i, n in enumerate(POSITIONS)]

    with tempfile.TemporaryDirectory() as tmp:
        d = Path(tmp)
        pl.DataFrame(rows, schema=["sampleId", "elementId", "abundance"], orient="row").write_csv(
            d / "in.csv"
        )
        (d / "structure.json").write_text(json.dumps(structure_of(plan)))
        (d / "plan.json").write_text(json.dumps(plan))
        argv = sys.argv
        try:
            sys.argv = [
                "design_enrichment.py",
                *("--input", str(d / "in.csv")),
                *("--plan", str(d / "structure.json")),
                *("--output", str(d / "out.csv")),
                *("--filtered_too_much", str(d / "ftm.txt")),
                *("--plot_data", str(d / "plot_data.csv")),
                *("--pseudo_count", str(pc)),
                *("--enrichment_threshold", str(enrichment_threshold)),
            ]
            design_enrichment.main()
            sys.argv = [
                "design_plots.py",
                *("--plot_data", str(d / "plot_data.csv")),
                *("--plan", str(d / "plan.json")),
                *("--plot_freq", str(d / "freq.csv")),
                *("--plot_bubble", str(d / "bubble.csv")),
                *("--plot_control", str(d / "control.csv")),
                *("--enrichment_threshold", str(enrichment_threshold)),
                *("--control_threshold", str(control_threshold)),
                *("--top_n", str(top_n)),
            ]
            design_plots.main()
        finally:
            sys.argv = argv
        return {
            "out": pl.read_csv(d / "out.csv"),
            "freq": pl.read_csv(d / "freq.csv"),
            "bubble": pl.read_csv(d / "bubble.csv"),
            "control": pl.read_csv(d / "control.csv"),
        }


#            lib   A    B    C1   C2
COUNTS = {
    "specific_A":  [1,  64,   1,   1,   1],   # rises in A only
    "specific_B":  [1,   1,  64,   1,   1],   # rises in B only
    "nonspecific": [1,  64,   1,  64,   1],   # rises in A and in control C1
    "weak_A":      [1,   4,   1,   1,   1],   # a small, real rise in A
    "weak_B":      [1,   1,   4,   1,   1],   # the same small rise in B
    "ctrl_only":   [1,   1,   1,  64,   1],   # rises only in the control
    "fell_ctrl":   [16, 256,  1,   1,   1],   # rises in A, falls in both controls
    "dud":         [1,   1,   1,   1,   1],
}

by = lambda df, col: dict(df.select("elementId", col).iter_rows())  # noqa: E731


print("\n== 1. the comparison arithmetic ==")
r = run(plan_of(), COUNTS)
out = r["out"]
close("c1 of specific_A", by(out, "c1")["specific_A"], fc(64, 1))
close("c3 of nonspecific", by(out, "c3")["nonspecific"], fc(64, 1))
close("c1 of weak_A", by(out, "c1")["weak_A"], fc(4, 1))
close("c3 of fell_ctrl", by(out, "c3")["fell_ctrl"], fc(1, 16))

print("\n== 2. the score is the raw target, as classic's Overall Log2FC is ==")
close("specific_A keeps its rise", by(out, "s1")["specific_A"], fc(64, 1))
close("a control never deducts from it", by(out, "s1")["nonspecific"], fc(64, 1))
close("a clone that only rose in control scores nothing", by(out, "s1")["ctrl_only"], fc(1, 1))
close("specific_B is judged in its own arm", by(out, "s2")["specific_B"], fc(64, 1))
close("specific_A scores nothing in B", by(out, "s2")["specific_A"], fc(1, 1))

print("\n== 3. the control column holds the best of the controls ==")
both = dict(COUNTS)
both["two_ctrls"] = [1, 64, 1, 16, 64]   # C1 rises, C2 rises further
r3 = run(plan_of(), both)
close("the larger control is the one reported",
      by(r3["out"], "s1_ctrl")["two_ctrls"], fc(64, 1))
close("a flat control reports nothing", by(r3["out"], "s1_ctrl")["specific_A"], fc(1, 1))
# classic mode reads a control the same way it reads a target maximum: a fall is no rise
close("a fallen control counts as no rise", by(r3["out"], "s1_ctrl")["fell_ctrl"], 0.0)

print("\n== 4. a per end point cutoff changes the class, and only for its own score ==")
# weak_A and weak_B hold the same number. A's cutoff is under it, B's is over it.
r4 = run(plan_of(thresholds={"A": 1.0, "B": 4.0}), COUNTS)
q1, q2 = by(r4["out"], "s1_quality"), by(r4["out"], "s2_quality")
check("weak_A clears A's cutoff of 1.0", q1["weak_A"] != "Non Binder", True)
check("weak_B misses B's cutoff of 4.0", q2["weak_B"], "Non Binder")
check("the same rise, two verdicts", (q1["weak_A"], q2["weak_B"]) != (q1["weak_A"], q1["weak_A"]),
      True)

print("\n== 5. with no cutoff of its own a score falls back to the run's ==")
r5 = run(plan_of(thresholds={"A": 1.0}), COUNTS, enrichment_threshold=4.0)
q1b, q2b = by(r5["out"], "s1_quality"), by(r5["out"], "s2_quality")
check("A still uses its own 1.0", q1b["weak_A"] != "Non Binder", True)
check("B falls back to the run's 4.0", q2b["weak_B"], "Non Binder")

print("\n== 6. no controls means no Non Binder class, as in classic mode ==")
p6 = plan_of()
for s in p6["scores"]:
    s["controls"] = []
r6 = run(p6, COUNTS)
check("nothing is a Non Binder without a control",
      "Non Binder" in set(by(r6["out"], "s1_quality").values()), False)
check("the score is the bare target",
      round(by(r6["out"], "s1")["nonspecific"], 3), round(fc(64, 1), 3))
check("and no specificity column is written", "s1_spec" in r6["out"].columns, False)

print("\n== 6b. specificity is decided on the best step, as classic's target_expr is ==")
spike = dict(COUNTS)
#                 lib   A    B   C1  C2   rose hard, then fell back
spike["rescuer"] = [1, 64, 1, 1, 1]
p6b = plan_of()
# give A two steps so the max and the overall differ
for c in p6b["comparisons"]:
    if c["id"] == "c1":
        c["num"], c["den"] = PID["A"], PID["lib"]
p6b["comparisons"].append({"id": "c5", "label": "B / A", "group": "A", "kind": "step",
                           "num": PID["B"], "den": PID["A"]})
p6b["scores"][0]["target"] = "c5"      # the overall ends low
p6b["scores"][0]["steps"] = ["c1", "c5"]  # but the first step was high
r6b = run(p6b, spike)
close("the overall fell", by(r6b["out"], "s1")["rescuer"], fc(1, 64))
close("the best step still stands", by(r6b["out"], "s1_max")["rescuer"], fc(64, 1))
check("and the class is read off the best step",
      by(r6b["out"], "s1_spec")["rescuer"], "Antigen-Specific")

print("\n== 6c. the maximum covers every pair of the path, as classic's does ==")
#               lib   A    B   C1  C2   dipped at the library, then rose
dip = dict(COUNTS)
dip["dipper"] = [16, 1, 1, 1, 1]
p6c = plan_of()
# a path of three: lib, then B, then A
p6c["scores"][0]["path"] = [PID["lib"], PID["B"], PID["A"]]
dip["dipper"] = [16, 256, 1, 1, 1]   # lib 16, B 1, A 256: the rise is B to A, off the baseline
r6c = run(p6c, dip)
close("the best pair is the one with no baseline in it",
      by(r6c["out"], "s1_max")["dipper"], fc(256, 1))
close("while the step against the baseline is smaller",
      by(r6c["out"], "c1")["dipper"], fc(256, 16))

print("\n== 7. binding specificity, classic's two-by-two ==")
ctrl = r["control"]
spec = {(e, s): b for e, s, b in ctrl.select("elementId", "Score", "BindingSpecificity").iter_rows()}
check("specific_A is antigen-specific", spec[("specific_A", "Overall Log2FC, A")],
      "Antigen-Specific")
check("nonspecific is non-specific", spec[("nonspecific", "Overall Log2FC, A")], "Non-Specific")
check("ctrl_only is a negative control", spec[("ctrl_only", "Overall Log2FC, A")],
      "Negative-Control")
check("dud is not enriched", spec[("dud", "Overall Log2FC, A")], "Not-Enriched")

print("\n== 8. a control's own cutoff decides when it counts as present ==")
r8 = run(plan_of(control_cuts={"c3": 99.0, "c4": 99.0}), COUNTS)
spec8 = {(e, s): b for e, s, b in
         r8["control"].select("elementId", "Score", "BindingSpecificity").iter_rows()}
check("an unreachable control cutoff clears the non-specific call",
      spec8[("nonspecific", "Overall Log2FC, A")], "Antigen-Specific")
check("and leaves the target's own call alone",
      spec8[("ctrl_only", "Overall Log2FC, A")], "Not-Enriched")
r8b = run(plan_of(control_cuts={"c3": 0.0}), COUNTS)
spec8b = {(e, s): b for e, s, b in
          r8b["control"].select("elementId", "Score", "BindingSpecificity").iter_rows()}
check("a cutoff of zero makes a flat control count as present",
      spec8b[("specific_A", "Overall Log2FC, A")], "Non-Specific")

print("\n== 9. nulls: a control that was never measured counts as absent ==")
# with no pseudo count a zero count makes the frequency zero, and the comparison null
sparse = dict(COUNTS)
sparse["unseen"] = [4, 64, 1, 0, 0]
r9 = run(plan_of(), sparse, pc=0.0)
o9 = r9["out"]
check("the control comparison is null", by(o9, "c3")["unseen"] is None, True)
close("the score is the target as measured", by(o9, "s1")["unseen"], fc(64, 4, pc=0.0))
check("an unmeasured control does not make it non-specific",
      by(o9, "s1_spec")["unseen"], "Antigen-Specific")

print("\n== 10. the plots take each end point at its own cutoff ==")
r10 = run(plan_of(thresholds={"A": 1.0}), COUNTS, enrichment_threshold=4.0)
plotted_A = {e for e, t in r10["bubble"].select("elementId", "Track").iter_rows() if t == "A"}
plotted_B = {e for e, t in r10["bubble"].select("elementId", "Track").iter_rows() if t == "B"}
check("weak_A is plotted under A's own cutoff of 1.0", "weak_A" in plotted_A, True)
check("weak_B is not, under B's fallback of 4.0", "weak_B" in plotted_B, False)

print("\n== 11. the specificity chart agrees with the table, always ==")
spec11 = {(e, s): b for e, s, b in
          r10["control"].select("elementId", "Score", "BindingSpecificity").iter_rows()}
table11 = by(r10["out"], "s1_spec")
check("weak_A counts as a hit under A's own cutoff",
      spec11[("weak_A", "Overall Log2FC, A")], "Antigen-Specific")
for e in COUNTS:
    key = (e, "Overall Log2FC, A")
    if key in spec11:
        check(f"{e}: chart and table say the same", spec11[key], table11[e])

print("\n== 12. controls stay out of the plots ==")
check("no control arm in the bubble", set(r["bubble"]["Comparison"]), {"A / lib", "B / lib"})
check("no control track in the frequency plot", set(r["freq"]["Track"]), {"A", "B"})
check("both targets reach the control scatter", set(r["control"]["Score"]),
      {"Overall Log2FC, A", "Overall Log2FC, B"})

print("\n== 13. the quality classes, against classic's rules ==")
q = by(out, "s1_quality")
check("specific_A is a stable binder", q["specific_A"], "Stable Binder")
check("dud is a non binder", q["dud"], "Non Binder")
# classic marks Non Binder where Binding Specificity is Negative-Control or Not-Enriched, which
# is exactly "the target did not clear the cutoff". Design asks the same question directly.
for element, (quality, specificity) in {
    e: (q[e], spec[(e, "Overall Log2FC, A")]) for e in COUNTS if (e, "Overall Log2FC, A") in spec
}.items():
    classic_non_binder = specificity in {"Negative-Control", "Not-Enriched"}
    check(f"{element}: Non Binder iff classic would say so",
          quality == "Non Binder", classic_non_binder)

print("\n== 14. every column of a row tells the same story ==")
# nonspecific rose as far in its control as in its target: it is a real riser, and non-specific
close("its Enrichment is its real rise", by(out, "s1")["nonspecific"], fc(64, 1))
close("its control rose as far", by(out, "s1_ctrl")["nonspecific"], fc(64, 1))
check("its class says non-specific", by(out, "s1_spec")["nonspecific"], "Non-Specific")
check("and its quality is not overridden", q["nonspecific"] != "Non Binder", True)

print("\n" + "=" * 70)
for n in notes:
    print("NOTE: " + n)
if failures:
    print(f"\n{len(failures)} FAILURES")
    for f in failures:
        print("  " + f)
    sys.exit(1)
print(f"\nall assertions passed; {len(notes)} note(s)")
