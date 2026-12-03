import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createPlRef, type ExperimentDesignData } from "@platforma-sdk/model";
import { describe, expect, test } from "vitest";
import { buildPlan, comparisonOptions, controlKey, designIdOf, posKey, readDesign } from "./design";

const D = designIdOf(createPlRef("samples", "design"));

const label = (ids: string[]) => ids.join(" + ");

const empty: ExperimentDesignData = {
  schemaVersion: 1,
  trajectories: {},
  partitions: {},
  panels: {},
  recurrence: null,
  labels: { materials: {}, trajectories: {}, partitions: {}, panels: {} },
};

const offered = (data: ExperimentDesignData) => {
  const design = readDesign(data, D, "Campaign");
  expect(design).toBeDefined();
  return comparisonOptions(design!, label).map((option) => [option.kind, option.value]);
};

/** Two arms off one pool, each with a line through it. */
const panelled: ExperimentDesignData = {
  ...empty,
  trajectories: {
    "trajectory:R2": { positions: [["IN"], ["R1"], ["R2"]], pieceOf: [null, null, null] },
    "trajectory:NEG": { positions: [["IN"], ["NEG"]], pieceOf: [null, null] },
  },
  panels: {
    "panel:IN": {
      anchor: { material: "IN", reads: ["IN"] },
      arms: [
        { material: "a", positions: [["R1"]], trajectories: ["trajectory:R2"] },
        { material: "b", positions: [["NEG"]], trajectories: ["trajectory:NEG"] },
      ],
    },
  },
};

describe("comparisonOptions", () => {
  test("offers the panel and not the trajectories it already computes", () => {
    expect(offered(panelled)).toEqual([["panel", "panel:IN"]]);
  });

  test("offers a trajectory no panel covers", () => {
    expect(
      offered({
        ...panelled,
        trajectories: {
          ...panelled.trajectories,
          "trajectory:SOLO": { positions: [["X"], ["Y"]], pieceOf: [null, null] },
        },
      }),
    ).toEqual([
      ["panel", "panel:IN"],
      ["trajectory", "trajectory:SOLO"],
    ]);
  });

  test("offers neither a partition nor the recurrence, which this block cannot run", () => {
    expect(
      offered({
        ...empty,
        partitions: { "partition:P": { material: "P", positions: [["A"], ["B"]] } },
        recurrence: { positions: [["A"], ["B"]] },
      }),
    ).toEqual([]);
  });

  test("files each tensor under its own id, and the recurrence under its type", () => {
    const design = readDesign(
      { ...panelled, recurrence: { positions: [["IN"], ["R1"]] } },
      D,
      "Campaign",
    );
    expect(Object.keys(design!.tensors).sort()).toEqual([
      "panel:IN",
      "recurrence",
      "trajectory:NEG",
      "trajectory:R2",
    ]);
  });

  test("a design that is not there yet is not read at all", () => {
    expect(readDesign(undefined, D, "Campaign")).toBeUndefined();
  });
});

/** One library panned in three arms, A then sorted at two gates, as Samples & Data derives it: a
 *  panel over the library (A ending at both gates, B, C) and a panel over A's last round. */
const armsWithAHistory = readDesign(
  JSON.parse(
    readFileSync(join(import.meta.dirname, "fixtures/arms-with-a-history.design.json"), "utf8"),
  ) as ExperimentDesignData,
  D,
  "Campaign",
)!;

/** Each score's label with the positions of each of its controls, by sample label. */
function controlsOf(ticks: string[]) {
  const plan = buildPlan(armsWithAHistory, { controlEnds: ticks, targetPieces: {} }, label).plan!;
  const name = (id: string) => plan.positions.find((p) => p.id === id)!.label;
  return Object.fromEntries(
    plan.scores.map((s) => [s.label, s.controls.map((c) => c.positions.map(name).join(" "))]),
  );
}
const tick = (tensor: string, end: string) => controlKey(tensor, posKey([end]));

describe("arms", () => {
  test("two unlabeled trajectories share a display group but not an arm", () => {
    const design = readDesign(
      {
        ...empty,
        trajectories: {
          "trajectory:A": { positions: [["A0"], ["A1"]], pieceOf: [null, null] },
          "trajectory:B": { positions: [["B0"], ["B1"]], pieceOf: [null, null] },
        },
      },
      D,
      "Campaign",
    )!;
    const plan = buildPlan(design, { controlEnds: [], targetPieces: {} }, label).plan!;
    expect(plan.scores.map((s) => s.group)).toEqual(["path", "path"]);
    const [a, b] = plan.scores.map((s) => s.armId);
    expect(a).not.toBe(b);
    // each path's comparisons and track carry its own arm
    expect(plan.comparisons.map((c) => c.armId)).toEqual([a, b]);
    expect(plan.tracks.map((t) => t.armId)).toEqual([a, b]);
  });
});

describe("target fraction", () => {
  test("the fraction not chosen has no path in the frequency plots", () => {
    const design = readDesign(
      {
        ...empty,
        trajectories: {
          "trajectory:HI": {
            positions: [["IN"], ["R1"], ["HI"]],
            pieceOf: [null, null, "partition:P"],
          },
          "trajectory:LO": {
            positions: [["IN"], ["R1"], ["LO"]],
            pieceOf: [null, null, "partition:P"],
          },
        },
        partitions: { "partition:P": { material: "P", positions: [["HI"], ["LO"]] } },
        panels: {
          "panel:IN": {
            anchor: { material: "IN", reads: ["IN"] },
            arms: [
              {
                material: "a",
                positions: [["R1"]],
                trajectories: ["trajectory:HI", "trajectory:LO"],
              },
            ],
          },
        },
      },
      D,
      "Campaign",
    )!;
    const { plan } = buildPlan(
      design,
      { controlEnds: [], targetPieces: { "partition:P": posKey(["HI"]) } },
      label,
    );
    const ends = plan!.tracks.map((t) => {
      const last = t.positions[t.positions.length - 1];
      return plan!.positions.find((p) => p.id === last)!.label;
    });
    expect(ends).toEqual(["HI"]);
  });
});

describe("identity", () => {
  test("a design is its pool address, and the plan carries it", () => {
    const plan = buildPlan(armsWithAHistory, { controlEnds: [], targetPieces: {} }, label).plan!;
    expect(plan.designId).toBe(designIdOf(createPlRef("samples", "design")));
  });
});

describe("controls", () => {
  test("a gate ticked in its sort is the control of the other gate, from where they part", () => {
    expect(controlsOf([tick("panel:A_R4", "A_edge")])).toEqual({
      "Overall Log2FC, conc_nM 5 · edge (from round 0)": [],
      "Overall Log2FC, conc_nM 5 · generous (from round 0)": [],
      "Overall Log2FC, conc_nM 250 (from round 0)": [],
      "Overall Log2FC, conc_nM 1 (from round 0)": [],
      "Overall Log2FC, generous (from round 4)": ["A_R4 A_edge"],
    });
  });

  test("a ticked end point is a control of every target, without the rounds it shares", () => {
    // as classic's negative antigens: every one counts against every target. A control never
    // shares samples with the target there, so here the shared rounds are left out.
    const aEdge = "LIB A_R1 A_R2 A_R3 A_R4 A_edge";
    expect(controlsOf([tick("panel:LIB", "A_edge")])).toEqual({
      "Overall Log2FC, conc_nM 5 · generous (from round 0)": ["LIB A_edge"],
      "Overall Log2FC, conc_nM 250 (from round 0)": [aEdge],
      "Overall Log2FC, conc_nM 1 (from round 0)": [aEdge],
      "Overall Log2FC, edge (from round 4)": [],
      "Overall Log2FC, generous (from round 4)": [],
    });
  });

  test("an arm with every end point ticked counts against the other arms", () => {
    const b = ["LIB B_R1 B_R2 B_R3 B_R4"];
    expect(controlsOf([tick("panel:LIB", "B_R4")])).toEqual({
      "Overall Log2FC, conc_nM 5 · edge (from round 0)": b,
      "Overall Log2FC, conc_nM 5 · generous (from round 0)": b,
      "Overall Log2FC, conc_nM 1 (from round 0)": b,
      "Overall Log2FC, edge (from round 4)": [],
      "Overall Log2FC, generous (from round 4)": [],
    });
  });

  test("a tick stored without its comparison holds in every comparison of the end point", () => {
    const aEdge = "LIB A_R1 A_R2 A_R3 A_R4 A_edge";
    expect(controlsOf([posKey(["A_edge"])])).toEqual({
      "Overall Log2FC, conc_nM 5 · generous (from round 0)": ["LIB A_edge"],
      "Overall Log2FC, conc_nM 250 (from round 0)": [aEdge],
      "Overall Log2FC, conc_nM 1 (from round 0)": [aEdge],
      "Overall Log2FC, generous (from round 4)": ["A_R4 A_edge"],
    });
  });

  test("a control is computed over its own arm's samples and the anchor", () => {
    const plan = buildPlan(
      armsWithAHistory,
      { controlEnds: [tick("panel:LIB", "B_R4")], targetPieces: {} },
      label,
    ).plan!;
    const name = (id: string) => plan.positions.find((p) => p.id === id)!.label;
    const s = plan.scores.find((s) => s.controls.length > 0)!;
    expect(s.controls[0]!.track.map(name)).toEqual(["LIB", "B_R1", "B_R2", "B_R3", "B_R4"]);
    // and a target over its whole arm, the line it did not take included
    const run = plan.runs.find((r) => r.id === s.run)!;
    expect(run.track.map(name)).toEqual(["LIB", "A_R1", "A_R2", "A_R3", "A_R4", "A_edge", "A_gen"]);
  });

  test("a control arm has no path in the frequency plots", () => {
    const tracksOf = (ticks: string[]) =>
      buildPlan(armsWithAHistory, { controlEnds: ticks, targetPieces: {} }, label).plan!.tracks.map(
        (t) => t.group,
      );
    const all = tracksOf([]);
    expect(all).toContain("conc_nM 250");
    expect(tracksOf([tick("panel:LIB", "B_R4")])).toEqual(all.filter((g) => g !== "conc_nM 250"));
  });

  test("a control carries its own cutoff", () => {
    const plan = buildPlan(
      armsWithAHistory,
      {
        controlEnds: [tick("panel:A_R4", "A_edge")],
        targetPieces: {},
        thresholds: { [posKey(["A_edge"])]: 5 },
      },
      label,
    ).plan!;
    const s = plan.scores.find((s) => s.controls.length > 0)!;
    expect(s.controls.map((c) => c.threshold)).toEqual([5]);
  });

  test("an end point scored in two comparisons gets a column of its own in each", () => {
    const plan = buildPlan(armsWithAHistory, { controlEnds: [], targetPieces: {} }, label).plan!;
    const gen = plan.scores.filter((s) => s.end === posKey(["A_gen"])).map((s) => s.column);
    expect(gen).toEqual([
      controlKey("panel:LIB", posKey(["A_gen"])),
      controlKey("panel:A_R4", posKey(["A_gen"])),
    ]);
    const b = plan.scores.find((s) => s.end === posKey(["B_R4"]))!;
    expect(b.column).toBe(b.end);
  });

  test("a score keeps its column when the end point is ticked in another comparison", () => {
    const plan = buildPlan(
      armsWithAHistory,
      { controlEnds: [tick("panel:A_R4", "A_gen")], targetPieces: {} },
      label,
    ).plan!;
    const gen = plan.scores.filter((s) => s.end === posKey(["A_gen"])).map((s) => s.column);
    expect(gen).toEqual([controlKey("panel:LIB", posKey(["A_gen"]))]);
  });

  test("each comparison offers its own end points, under where it measures from", () => {
    const plan = buildPlan(armsWithAHistory, { controlEnds: [], targetPieces: {} }, label).plan!;
    expect(plan.ends.map((e) => [e.comparison, e.name])).toEqual([
      ["from round 0", "conc_nM 5 · edge"],
      ["from round 0", "conc_nM 5 · generous"],
      ["from round 0", "conc_nM 250 · round 4"],
      ["from round 0", "conc_nM 1 · round 4"],
      ["from round 4", "edge · round 5"],
      ["from round 4", "generous · round 5"],
    ]);
  });
});

describe("a control with no baseline", () => {
  /** Two targets panned twice and a control panned once, off a library that was not sequenced. */
  const design = readDesign(
    {
      ...empty,
      trajectories: {
        "trajectory:A": { positions: [["A1"], ["A2"]], pieceOf: [null, null] },
        "trajectory:B": { positions: [["B1"], ["B2"]], pieceOf: [null, null] },
      },
      panels: {
        "panel:LIB": {
          anchor: { material: "LIB", reads: [] },
          arms: [
            { material: "a", positions: [["A1"]], trajectories: ["trajectory:A"] },
            { material: "b", positions: [["B1"]], trajectories: ["trajectory:B"] },
            { material: "ctl", positions: [["CTL"]], trajectories: [] },
          ],
        },
      },
    },
    D,
    "Campaign",
  )!;
  const planOf = (controlEnds: string[]) =>
    buildPlan(design, { controlEnds, targetPieces: {} }, label).plan!;

  test("is offered to tick, and unticked changes nothing", () => {
    const plan = planOf([]);
    const ctl = plan.ends.find((e) => e.end === posKey(["CTL"]))!;
    expect(ctl).toMatchObject({ role: "target", presence: true });
    expect(plan.scores.every((s) => s.controls.length === 0)).toBe(true);
  });

  test("ticked, it counts against every target by frequency", () => {
    const plan = planOf([controlKey("panel:LIB", posKey(["CTL"]))]);
    const ctl = plan.positions.find((p) => p.label === "CTL")!.id;
    // one position: read by frequency, as classic reads a control with one condition
    expect(plan.scores.map((s) => s.controls.map((c) => c.positions))).toEqual([[[ctl]], [[ctl]]]);
    expect(plan.arms.find((a) => a.split === "ctl")!.role).toBe("control");
  });
});
