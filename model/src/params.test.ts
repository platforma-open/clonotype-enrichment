import type { BlockParams } from "@platforma-open/milaboratories.clonotype-enrichment.kind";
import {
  BlockStorageFacadeCallbacks,
  createColumnValueId,
  createGlobalPObjectId,
  getStorageData,
  normalizeBlockStorage,
} from "@platforma-sdk/model";
import { beforeAll, describe, expect, test } from "vitest";
import type { BlockData } from "./index";
import { applyParams, deriveTemplateParams } from "./params";

const callbackRegistry: Record<string, (...json: string[]) => unknown> = {};
let defaults: () => BlockData;

beforeAll(async () => {
  Object.assign(globalThis, { cfgRenderCtx: { callbackRegistry } });
  await import("./index");
  defaults = () => {
    const storage = normalizeBlockStorage<BlockData>(
      JSON.parse(String(callbackRegistry[BlockStorageFacadeCallbacks.StorageInitial]())),
    );
    return getStorageData(storage);
  };
});

/** As the block receives it: params cross a JSON boundary, which drops undefined keys. */
const viaJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const abundance = createGlobalPObjectId("clonotyping", "abundance");
const clusterAbundance = createGlobalPObjectId("clustering", "abundance");
const subset = createGlobalPObjectId("labeling", "labels.F");
const condition = createGlobalPObjectId("samples", "metadata.condition");
const antigen = createGlobalPObjectId("samples", "metadata.antigen");
const sequence = createGlobalPObjectId("clonotyping", "aaSequence");
const day = (v: string) => createColumnValueId({ column: condition, value: v });
const target = (v: string) => createColumnValueId({ column: antigen, value: v });
const designRef = { __isRef: true as const, blockId: "samples", name: "design.D1" };

/** A classic run over a condition column, every setting moved off its default, with view state. */
function classic(): BlockData {
  return {
    ...defaults(),
    customBlockLabel: "Panning",
    subtitleLabel: "CDR3 aa",
    abundanceRef: clusterAbundance,
    filterRef: subset,
    clonotypeAbundanceRef: abundance,
    conditionColumnRef: condition,
    conditionOrder: [day("Day 0"), day("Day 7"), day("Day 14")],
    downsampling: { type: "hypergeometric", valueChooser: "fixed", n: 10000 },
    clonotypeDefinition: [sequence],
    FilteringConfig: {
      baseFilter: "shared",
      minAbundance: { enabled: true, threshold: 5, metric: "frequency" },
      presentInRounds: { enabled: true, rounds: [day("Day 7")], logic: "AND" },
      excludeSequencedLibrary: false,
    },
    additionalEnrichmentExports: ["Day 14 vs Day 0"],
    antigenControlConfig: {
      antigenEnabled: true,
      controlEnabled: true,
      antigenColumnRef: antigen,
      targetAntigen: target("HER2"),
      negativeAntigens: [target("BSA")],
      controlThreshold: 2,
      singleControlFrequencyThreshold: 0.05,
      controlConditionsOrder: [day("Day 7")],
      sequencedLibraryEnabled: true,
      sequencedLibraryAntigen: target("Library"),
    },
    enrichmentThreshold: 3,
    pseudoCount: 0.5,
    tableState: {
      ...defaults().tableState,
      pTableParams: { sorting: [], filters: [], hiddenColIds: null },
    } as BlockData["tableState"],
    bubbleState: { ...defaults().bubbleState, title: "Enrichment by round" },
    scatterState: { ...defaults().scatterState, currentTab: "settings" },
    excludedAlertDismissedKey: '["Day 3"]',
  };
}

/** A run over an experiment design, with the plan built from its choices. */
function withDesign(): BlockData {
  return {
    ...classic(),
    inputMode: "design",
    designRef,
    designControlMode: "pooled",
    designControlEnds: ['["S2"]'],
    designTargetPieces: { T1: '["P1"]' },
    designThresholdMode: "endpoint",
    designThresholds: { '["S2"]': 4 },
    designPlan: { designId: createGlobalPObjectId("samples", "design.D1"), scores: [] } as never,
  };
}

const datas = () => ({ defaults: defaults(), classic: classic(), withDesign: withDesign() });
const params = (): Record<string, BlockParams> => ({
  none: {},
  some: { abundanceRef: abundance, enrichmentThreshold: 4 },
  classic: viaJson(deriveTemplateParams(classic())),
  withDesign: viaJson(deriveTemplateParams(withDesign())),
});

describe("applyParams", () => {
  test("writing a block's own params back leaves it as it is", () => {
    for (const data of Object.values(datas())) {
      expect(applyParams(data, viaJson(deriveTemplateParams(data)))).toEqual(data);
    }
  });

  test("the params a block exports depend only on the params written, not on the data before", () => {
    for (const p of Object.values(params())) {
      const expected = deriveTemplateParams(applyParams(defaults(), p));
      for (const data of Object.values(datas())) {
        expect(deriveTemplateParams(applyParams(data, p))).toEqual(expected);
      }
    }
  });

  test("a block created from params is the one `init` used to build: each param over its default", () => {
    for (const p of Object.values(params())) {
      expect(applyParams(defaults(), p)).toEqual({ ...defaults(), ...p });
    }
  });

  test("a setting the params leave out is its default, not the value it had", () => {
    const applied = applyParams(withDesign(), {});
    expect(deriveTemplateParams(applied)).toEqual(deriveTemplateParams(defaults()));
    expect(applied.abundanceRef).toBeUndefined();
    expect(applied.designRef).toBeUndefined();
  });

  test("keeps the table and graph states and the dismissed alert", () => {
    const data = withDesign();
    const applied = applyParams(data, params().some);
    for (const key of [
      "tableState",
      "bubbleState",
      "lineState",
      "stackedState",
      "scatterState",
      "boxState",
      "excludedAlertDismissedKey",
    ] as const) {
      expect(applied[key]).toEqual(data[key]);
    }
  });

  test("keeps the subtitle label while the clonotype definition stays, clears it when it changes", () => {
    const data = classic();
    const same = viaJson({ ...deriveTemplateParams(data), enrichmentThreshold: 5 });
    expect(applyParams(data, same).subtitleLabel).toBe("CDR3 aa");
    const other = { ...same, clonotypeDefinition: [] };
    expect(applyParams(data, other).subtitleLabel).toBe("");
  });

  test("keeps the design plan while what it was built from stays, drops it when that changes", () => {
    const data = withDesign();
    const p = viaJson(deriveTemplateParams(data));
    expect(applyParams(data, { ...p, enrichmentThreshold: 5 }).designPlan).toEqual(data.designPlan);
    for (const changed of [
      { designThresholds: { '["S2"]': 5 } },
      { designControlEnds: [] },
      { designRef: { ...designRef, name: "design.D2" } },
      { abundanceRef: abundance },
    ]) {
      expect(applyParams(data, { ...p, ...changed }).designPlan).toBeUndefined();
    }
  });
});
