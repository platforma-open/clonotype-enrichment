import type { ExperimentDesignData } from "@platforma-sdk/model";
import { describe, expect, test } from "vitest";
import { comparisonOptions, readDesign } from "./design";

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
  const design = readDesign(data, "D", "Campaign");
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

  test("a design that is not there yet is not read at all", () => {
    expect(readDesign(undefined, "D", "Campaign")).toBeUndefined();
  });
});
