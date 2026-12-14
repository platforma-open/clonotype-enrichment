import type {
  AntigenControlConfig,
  BlockParams,
} from "@platforma-open/milaboratories.clonotype-enrichment.kind";
import { canonicalizeJson } from "@platforma-sdk/model";
import type { BlockData } from "./index";

/** The settings the params describe that have a default; the rest are unset until picked. */
type Settings = Pick<
  BlockData,
  | "customBlockLabel"
  | "conditionOrder"
  | "downsampling"
  | "clonotypeDefinition"
  | "FilteringConfig"
  | "additionalEnrichmentExports"
  | "antigenControlConfig"
  | "enrichmentThreshold"
  | "pseudoCount"
>;

/** What a block holds for each setting the params describe, until the user or the params set it. */
export function defaultSettings(): Settings {
  return {
    customBlockLabel: "",
    conditionOrder: [],
    downsampling: { type: "none", valueChooser: "auto" },
    clonotypeDefinition: [],
    FilteringConfig: {
      baseFilter: "single-sample",
      minAbundance: { enabled: false, threshold: 100, metric: "count" },
      presentInRounds: { enabled: false, rounds: [], logic: "OR" },
      excludeSequencedLibrary: true,
    },
    additionalEnrichmentExports: [],
    antigenControlConfig: {
      antigenEnabled: false,
      controlEnabled: false,
      negativeAntigens: [],
      controlThreshold: 1.0,
      singleControlFrequencyThreshold: 0.01,
      controlConditionsOrder: [],
      sequencedLibraryEnabled: false,
      sequencedLibraryAntigen: undefined,
    },
    enrichmentThreshold: 2.0,
    pseudoCount: 1,
  };
}

/**
 * The params a project exported as a template hands the block it seeds — the inverse of
 * {@link applyParams}.
 *
 * Table state, the five graph states and the dismissed-alert key are view state and never cross
 * the boundary; neither do the subtitle label and the design plan, which are derived.
 * `clonotypeAbundanceRef` crosses although the user never picks it — the UI derives it from the
 * `discoveredClonotypeAbundance` output — because it feeds the args: a block created without it
 * runs without it, and the UI writing it on the first open changes the args of a block that has
 * already run, making it and every block below it stale.
 */
export function deriveTemplateParams(data: BlockData): BlockParams {
  return {
    abundanceRef: data.abundanceRef,
    filterRef: data.filterRef,
    clonotypeAbundanceRef: data.clonotypeAbundanceRef,

    conditionColumnRef: data.conditionColumnRef,
    conditionOrder: data.conditionOrder,
    clonotypeDefinition: data.clonotypeDefinition,
    downsampling: data.downsampling,
    FilteringConfig: data.FilteringConfig,
    antigenControlConfig: withoutNegativeControlFlags(data.antigenControlConfig),
    enrichmentThreshold: data.enrichmentThreshold,
    pseudoCount: data.pseudoCount,
    additionalEnrichmentExports: data.additionalEnrichmentExports,

    // The design and its choices; the plan stays behind (see the kind's BlockParams).
    inputMode: data.inputMode,
    designRef: data.designRef,
    designControlMode: data.designControlMode,
    designControlEnds: data.designControlEnds,
    designTargetPieces: data.designTargetPieces,
    designThresholdMode: data.designThresholdMode,
    designThresholds: data.designThresholds,

    customBlockLabel: data.customBlockLabel,
  };
}

/**
 * Puts params onto block data — the inverse of {@link deriveTemplateParams}. A block created from
 * params gets them on top of its defaults; a block reconfigured by them gets them on top of its
 * current data.
 *
 * Every setting the params describe is written from them, whole: one they leave out is the
 * default, or unset where it has none. Table and graph states and the dismissed-alert key are
 * kept. So are the two fields derived from settings, each only while the settings it was derived
 * from stay as they were: the subtitle label names the clonotype-definition columns, and is
 * cleared for the UI to fill in again when they change; the design plan reaches the args, and is
 * dropped when the design, the input or a design choice changes, so the block asks for the plan
 * to be built again rather than running one built for other choices.
 */
export function applyParams(data: BlockData, params: BlockParams): BlockData {
  const defaults = defaultSettings();
  const applied: BlockData = {
    ...data,
    abundanceRef: params.abundanceRef,
    filterRef: params.filterRef,
    clonotypeAbundanceRef: params.clonotypeAbundanceRef,

    conditionColumnRef: params.conditionColumnRef,
    conditionOrder: params.conditionOrder ?? defaults.conditionOrder,
    clonotypeDefinition: params.clonotypeDefinition ?? defaults.clonotypeDefinition,
    downsampling: params.downsampling ?? defaults.downsampling,
    FilteringConfig: params.FilteringConfig ?? defaults.FilteringConfig,
    antigenControlConfig: params.antigenControlConfig ?? defaults.antigenControlConfig,
    enrichmentThreshold: params.enrichmentThreshold ?? defaults.enrichmentThreshold,
    pseudoCount: params.pseudoCount ?? defaults.pseudoCount,
    additionalEnrichmentExports:
      params.additionalEnrichmentExports ?? defaults.additionalEnrichmentExports,

    inputMode: params.inputMode,
    designRef: params.designRef,
    designControlMode: params.designControlMode,
    designControlEnds: params.designControlEnds,
    designTargetPieces: params.designTargetPieces,
    designThresholdMode: params.designThresholdMode,
    designThresholds: params.designThresholds,

    customBlockLabel: params.customBlockLabel ?? defaults.customBlockLabel,
  };
  return {
    ...applied,
    subtitleLabel: same(data.clonotypeDefinition, applied.clonotypeDefinition)
      ? data.subtitleLabel
      : "",
    designPlan: same(planInputs(data), planInputs(applied)) ? data.designPlan : undefined,
  };
}

/**
 * The antigen and control setup without the negative-control flags data stored before `v5`
 * carries. Args and template params go through it too, so data not yet migrated sends neither
 * flag to the workflow nor into a template.
 */
export function withoutNegativeControlFlags(config: AntigenControlConfig): AntigenControlConfig {
  const {
    hasSingleConditionNegativeControl: _single,
    hasMultiConditionNegativeControl: _multi,
    ...rest
  } = config as AntigenControlConfig & {
    hasSingleConditionNegativeControl?: boolean;
    hasMultiConditionNegativeControl?: boolean;
  };
  return rest;
}

// Internals

/** What `planDesign` builds the design plan from. */
function planInputs(data: BlockData) {
  return {
    designRef: data.designRef,
    abundanceRef: data.abundanceRef,
    designControlMode: data.designControlMode,
    designControlEnds: data.designControlEnds,
    designTargetPieces: data.designTargetPieces,
    designThresholdMode: data.designThresholdMode,
    designThresholds: data.designThresholds,
  };
}

/** Equal as stored: compared as canonical JSON, so key order and undefined keys do not count. */
function same<T>(a: T, b: T): boolean {
  return canonicalizeJson(a as never) === canonicalizeJson(b as never);
}
