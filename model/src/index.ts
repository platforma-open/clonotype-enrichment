import type { GraphMakerState } from "@milaboratories/graph-maker";
import type {
  AntigenControlConfig,
  DownsamplingParameters,
  FilteringConfig,
} from "@platforma-open/milaboratories.clonotype-enrichment.kind";
import { kind } from "@platforma-open/milaboratories.clonotype-enrichment.kind";
import type {
  ColumnUniversalId,
  ColumnValueId,
  DatasetOption,
  PFrameHandle,
  PlDataTableStateV2,
  GlobalPObjectId,
  PlRef,
  PObjectSpec,
  ArgsIssue,
} from "@platforma-sdk/model";
import {
  Annotation,
  BlockModelV3,
  ColumnsCollection,
  DataModelBuilder,
  buildDatasetOptions,
  canonicalizeAxisId,
  columnValueLabel,
  createPFrameForGraphs,
  createPlDataTableStateV2,
  createPlDataTableV3,
  deriveColumnOptions,
  deriveExperimentDesignOptions,
  designSamples,
  experimentDesign,
  experimentDesignSampleAxis,
  isColumnUniversalId,
  listExperimentDesigns,
  isColumnValueId,
  isPColumnSpec,
  readAnnotationJson,
} from "@platforma-sdk/model";
import {
  ABUNDANCE_LABELS,
  PRIMARY_ABUNDANCE,
  designInputValue,
  parseRunColumn,
  toColumnId,
} from "./abundance";
import { getClonotypeDefinitionOptions } from "./clonotype_definition";
import { findColumn, getOutputColumns, toIdsAndSpecs, toPColumns } from "./columns";
import { buildPlan, designIdOf, readDesign, type Design, type Plan } from "./design";
import { getMetadataOptions } from "./metadata_columns";
import {
  getAbundanceSamples,
  getAntigenValuesSource,
  getComparisonOptions,
  getConditionValuesSource,
  listPickedComparisons,
} from "./metadata_values";
import type {
  AntigenControlConfigV1,
  BlockDataV1,
  BlockDataV2,
  DownsamplingParametersV1,
  FilteringConfigV1,
} from "./stored_data";
import type { ParentInput, ParentNormalization, ParentRunSummary } from "./parentNormalization";
export type * from "@milaboratories/helpers";
export * from "./design";
export { fromDatasetSelection, toDatasetSelection } from "./abundance";
export type { AbundancePick } from "./abundance";
export type { ClonotypeColumnOption } from "./clonotype_definition";
export type { MetadataOption } from "./metadata_columns";
export { buildMetadataValuePickers, deriveMetadataValues } from "./metadata_values";
export type {
  AntigenConditions,
  MetadataColumnFrame,
  MetadataValuePickers,
  MetadataValues,
  PickedValueOption,
  SampleValue,
  SampleValues,
} from "./metadata_values";
export type { ParentNormalization, ParentRunSummary } from "./parentNormalization";

// The analysis-configuration shapes are the block's init-params contract, so
// they are declared by the kind and re-exported here: the model depends on the
// kind, never the other way round, and every existing `from "...model"` import
// keeps resolving.
export type {
  AntigenControlConfig,
  DownsamplingParameters,
  FilteringConfig,
} from "@platforma-open/milaboratories.clonotype-enrichment.kind";

type OldArgs = {
  defaultBlockLabel: string;
  customBlockLabel: string;
  abundanceRef?: PlRef;
  conditionColumnRef?: string;
  conditionOrder: string[];
  downsampling: DownsamplingParametersV1;
  FilteringConfig: FilteringConfigV1;
  clonotypeDefinition: string[];
  additionalEnrichmentExports: string[];
  antigenControlConfig: AntigenControlConfigV1;
  enrichmentThreshold: number;
  pseudoCount: number;
};

type OldUiState = {
  tableState: PlDataTableStateV2;
  bubbleState: GraphMakerState;
  lineState: GraphMakerState;
  stackedState: GraphMakerState;
  scatterState: GraphMakerState;
  boxState: GraphMakerState;
  /** When set, the "conditions excluded by target" alert is hidden until the excluded list changes (key = sorted excluded conditions). */
  excludedAlertDismissedKey?: string;
};

/**
 * Antigen and control setup as stored up to `v4`: also two flags telling whether one or several
 * negative-control conditions are picked, which the UI kept in sync and nothing read.
 */
type AntigenControlConfigV4 = AntigenControlConfig & {
  hasSingleConditionNegativeControl: boolean;
  hasMultiConditionNegativeControl: boolean;
};

/** Up to `v6` a design was also held by the id its publisher filed it under. */
type BlockDataV6 = BlockData & { designId?: string };

type BlockDataV4 = Omit<BlockDataV6, "antigenControlConfig"> & {
  antigenControlConfig: AntigenControlConfigV4;
};

type BlockDataV3 = Omit<BlockDataV4, "subtitleLabel"> & {
  defaultBlockLabel: string;
};

/** Whether an experiment's control end points are judged against, or left out of, the scores. */
export type DesignControlMode = "none" | "pooled";

/** Whether one cutoff covers the whole run, or each end point carries its own. */
export type DesignThresholdMode = "global" | "endpoint";

/** The mode in force. Drafts saved before the switch existed keep the controls they had picked. */
export function designControlMode(data: {
  designControlMode?: DesignControlMode;
  designControlEnds?: string[];
}): DesignControlMode {
  return data.designControlMode ?? (data.designControlEnds?.length ? "pooled" : "none");
}

/** The plan for the block's design choices, with `labels` naming the samples. Called by the UI
 *  with `designInputOptions`' design and labels, in the handler of the change it plans for. */
export function planDesign(
  design: Design,
  labels: Record<string, string>,
  data: Pick<
    BlockData,
    | "designControlMode"
    | "designControlEnds"
    | "designTargetPieces"
    | "designThresholdMode"
    | "designThresholds"
  >,
) {
  return buildPlan(
    design,
    {
      controlEnds: designControlMode(data) === "pooled" ? (data.designControlEnds ?? []) : [],
      targetPieces: data.designTargetPieces ?? {},
      thresholds: data.designThresholdMode === "endpoint" ? (data.designThresholds ?? {}) : {},
    },
    (ids) => ids.map((id) => labels[id] ?? id).join(" + "),
  );
}

export type BlockData = {
  customBlockLabel: string;
  // Labels of the chosen clonotype-definition columns as the result pool shows them, kept in
  // sync by the UI; feeds the subtitle only, never the workflow.
  subtitleLabel?: string;
  abundanceRef?: ColumnUniversalId;
  /** Subset column picked with the abundance in PlDatasetSelector (e.g. a Repertoire Labeling label). */
  filterRef?: ColumnUniversalId;
  conditionColumnRef?: ColumnUniversalId;
  conditionOrder: ColumnValueId[];
  downsampling: DownsamplingParameters;
  FilteringConfig: FilteringConfig;
  clonotypeDefinition: ColumnUniversalId[];
  /**
   * Cluster-mode only: column id of the upstream per-element primary abundance the
   * input cluster abundance was built from (per clonotype for VDJ clusters, per
   * variant for peptide clusters).
   */
  clonotypeAbundanceRef?: ColumnUniversalId;
  additionalEnrichmentExports: string[];
  antigenControlConfig: AntigenControlConfig;
  enrichmentThreshold: number; // Default: 2.0 log2 FC
  pseudoCount: number; // Default: 1
  tableState: PlDataTableStateV2;
  bubbleState: GraphMakerState;
  lineState: GraphMakerState;
  stackedState: GraphMakerState;
  scatterState: GraphMakerState;
  boxState: GraphMakerState;
  excludedAlertDismissedKey?: string;

  // ---- Experiment design ----
  // The dataset is picked first; a design is then picked over it. When `designRef` is set, the
  // condition column, condition order and antigen / control settings are not used: the
  // comparisons come from the design.
  /** Which input the user is choosing. Held on its own, as the mode is set before the design. */
  inputMode?: "dataset" | "design";
  /** The design object in the result pool: the design's only identity (see `designIdOf`). */
  designRef?: PlRef;
  /** Whether the end points marked as controls are used at all. */
  designControlMode?: DesignControlMode;
  /** End point keys marked as controls (see `posKey`). */
  designControlEnds?: string[];
  /** Partition tensor id -> chosen target piece (see `posKey`). */
  designTargetPieces?: Record<string, string>;
  /** Whether the enrichment cutoff is one value for the run or one per end point. */
  designThresholdMode?: DesignThresholdMode;
  /** End point -> its own enrichment cutoff; read only in "endpoint" mode. */
  designThresholds?: Record<string, number>;
  /** The plan built from the choices above (`planDesign`). Written by the UI in the same change
   *  as a choice, never by a watcher, so an upstream rename does not stale the block. */
  designPlan?: Plan;
};

/** Settings part of the block label, shared by the trace label and the subtitle. */
export function labelFromParams(data: BlockData): string {
  const parts: string[] = [];
  if (data.conditionOrder.length > 0) {
    parts.push(data.conditionOrder.map(columnValueLabel).join("-"));
  }
  const { antigenEnabled, targetAntigen } = data.antigenControlConfig;
  if (antigenEnabled && targetAntigen) {
    parts.push(columnValueLabel(targetAntigen));
  }
  parts.push(FILTERING_LABELS[data.FilteringConfig.baseFilter]);
  return parts.join(", ");
}

/** Subtitle shown when the user has not set a custom block label. */
export function defaultSubtitle(data: BlockData): string {
  return [data.subtitleLabel, labelFromParams(data)].filter(Boolean).join(", ");
}

const FILTERING_LABELS: Record<FilteringConfig["baseFilter"], string> = {
  none: "No filtering",
  shared: "Shared (all conditions)",
  "single-sample": "Multiple conditions",
};

/**
 * The antigen and control setup without the negative-control flags data stored before `v5`
 * carries. Args and template params go through it too, so data not yet migrated sends neither
 * flag to the workflow nor into a template.
 */
function withoutNegativeControlFlags(config: AntigenControlConfig): AntigenControlConfig {
  const {
    hasSingleConditionNegativeControl: _single,
    hasMultiConditionNegativeControl: _multi,
    ...rest
  } = config as AntigenControlConfigV4;
  return rest;
}

function withFreeFacetAxes(state: GraphMakerState): GraphMakerState {
  const axes = state.axesSettings;
  return { ...state, axesSettings: { ...axes, other: { ...axes?.other, facetSharedBy: "none" } } };
}

function migrateScatterStateToUmap(state: GraphMakerState): GraphMakerState {
  const optionsState = state?.optionsState;
  if (optionsState?.type !== "scatterplot" || optionsState.components === undefined) return state;

  // "scatterplot-umap" has no shape input, this is the only difference from "scatterplot"
  const { shape: _shape, ...components } = optionsState.components;
  return {
    ...state,
    optionsState: {
      ...optionsState,
      type: "scatterplot-umap",
      components,
    },
  };
}

/**
 * Moves stored data to column ids. A ref to an upstream output becomes the result-pool id of
 * that output, which names the same block and column. The condition and antigen columns were
 * picked by ids anchored against the abundance column and their values stored plain; neither
 * names the block that produced the metadata, so they cannot become column ids and column value
 * ids and are dropped, to be picked again. So are clonotype-definition columns picked by
 * anchored ids; without them a clonotype is the abundance column's element.
 */
function toColumnIds(data: BlockDataV2): BlockDataV3 {
  const ref = (stored: PlRef | undefined) =>
    stored === undefined ? undefined : toColumnId(stored);
  const column = (stored: string | undefined) => (isColumnUniversalId(stored) ? stored : undefined);
  const value = (picked: string | undefined) => (isColumnValueId(picked) ? picked : undefined);
  const values = (picked: string[]) => picked.filter(isColumnValueId);

  const config = data.antigenControlConfig;
  return {
    ...data,
    abundanceRef: ref(data.abundanceRef),
    filterRef: ref(data.filterRef),
    clonotypeAbundanceRef: ref(data.clonotypeAbundanceRef),
    conditionColumnRef: column(data.conditionColumnRef),
    conditionOrder: values(data.conditionOrder),
    clonotypeDefinition: data.clonotypeDefinition.filter(isColumnUniversalId),
    FilteringConfig: {
      ...data.FilteringConfig,
      presentInRounds: {
        ...data.FilteringConfig.presentInRounds,
        rounds: values(data.FilteringConfig.presentInRounds.rounds),
      },
    },
    antigenControlConfig: {
      ...config,
      antigenColumnRef: column(config.antigenColumnRef),
      targetAntigen: value(config.targetAntigen),
      negativeAntigens: values(config.negativeAntigens),
      controlConditionsOrder: values(config.controlConditionsOrder),
      sequencedLibraryAntigen: value(config.sequencedLibraryAntigen),
    },
  };
}

const dataModel = new DataModelBuilder({ kind })
  .from<BlockDataV1>("v1")
  .upgradeLegacy<OldArgs, OldUiState>(({ args, uiState }) => ({
    ...args,
    tableState: uiState.tableState,
    bubbleState: uiState.bubbleState,
    lineState: uiState.lineState,
    stackedState: uiState.stackedState,
    scatterState: uiState.scatterState,
    boxState: uiState.boxState,
    excludedAlertDismissedKey: uiState.excludedAlertDismissedKey,
  }))
  .migrate<BlockDataV2>("v2", (data) => ({
    ...data,
    scatterState: migrateScatterStateToUmap(data.scatterState),
  }))
  .migrate<BlockDataV3>("v3", toColumnIds)
  // The old label mixed clonotype-definition column labels from the result pool with settings;
  // the settings part is recomputed from data, and the column part returns once the block is opened.
  .migrate<BlockDataV4>("v4", ({ defaultBlockLabel: _, ...rest }) => ({
    ...rest,
    subtitleLabel: "",
  }))
  // The negative-control flags only mirrored the picked control conditions; the workflow derives
  // what it needs from those conditions itself.
  .migrate<BlockDataV6>("v5", (data) => ({
    ...data,
    antigenControlConfig: withoutNegativeControlFlags(data.antigenControlConfig),
  }))
  // The bubble, line and bar plots facet where they tabbed before. Their facets keep their own
  // axes, since the parts hold different conditions; the shared default meant nothing while tabbed.
  .migrate<BlockDataV6>("v6", (data) => ({
    ...data,
    bubbleState: withFreeFacetAxes(data.bubbleState),
    lineState: withFreeFacetAxes(data.lineState),
    stackedState: withFreeFacetAxes(data.stackedState),
  }))
  // A design is told apart by its pool address, which `designRef` already held. The publisher's id
  // is unique only inside its block, and the plan was filed under it, so a plan cannot be shown to
  // be the held design's and is dropped; "Update plan" builds it again.
  .migrate<BlockData>("v7", ({ designId: _, designPlan: _plan, ...rest }) => rest)
  // `params` is absent when a block is created by hand rather than from a
  // template, so every field the contract carries keeps its own default.
  .init(({ params }) => ({
    ...params,
    customBlockLabel: params?.customBlockLabel ?? "",
    subtitleLabel: "",
    conditionOrder: params?.conditionOrder ?? [],
    downsampling: params?.downsampling ?? {
      type: "none",
      valueChooser: "auto",
    },
    clonotypeDefinition: params?.clonotypeDefinition ?? [],
    FilteringConfig: params?.FilteringConfig ?? {
      baseFilter: "single-sample",
      minAbundance: {
        enabled: false,
        threshold: 100,
        metric: "count",
      },
      presentInRounds: {
        enabled: false,
        rounds: [],
        logic: "OR",
      },
      excludeSequencedLibrary: true,
    },
    additionalEnrichmentExports: params?.additionalEnrichmentExports ?? [],
    antigenControlConfig: params?.antigenControlConfig ?? {
      antigenEnabled: false,
      controlEnabled: false,
      negativeAntigens: [],
      controlThreshold: 1.0,
      // singleControlFoldChangeThreshold: 10.0,
      singleControlFrequencyThreshold: 0.01,
      controlConditionsOrder: [],
      sequencedLibraryEnabled: false,
      sequencedLibraryAntigen: undefined,
    },
    enrichmentThreshold: params?.enrichmentThreshold ?? 2.0,
    pseudoCount: params?.pseudoCount ?? 1,
    tableState: createPlDataTableStateV2(),
    bubbleState: {
      title: "Enrichment",
      template: "bubble",
      axesSettings: { other: { facetSharedBy: "none" } },
      layersSettings: {
        bubble: {
          normalizationDirection: null,
        },
      },
      currentTab: null,
    },
    lineState: {
      title: "Top enriched sequences",
      template: "curve_dots",
      axesSettings: { other: { facetSharedBy: "none" } },
      currentTab: null,
      layersSettings: {
        curve: {
          smoothing: false,
        },
      },
    },
    stackedState: {
      title: "Top enriched sequences",
      template: "stackedArea",
      axesSettings: { other: { facetSharedBy: "none" } },
      currentTab: null,
    },
    scatterState: {
      title: "Binding specificity",
      template: "dots",
      currentTab: null,
    },
    boxState: {
      title: "Control Box Plot",
      template: "box",
      currentTab: null,
    },
    excludedAlertDismissedKey: undefined,
  }));

// Key axes of the datasets this block filters: bulk and single-cell clonotypes, and variants.
const DATASET_KEY_AXES: ReadonlySet<string> = new Set([
  "pl7.app/vdj/clonotypeKey",
  "pl7.app/vdj/scClonotypeKey",
  "pl7.app/variantKey",
]);

/** The abundance columns this block runs over, each with its subset columns (e.g. Repertoire
 *  Labeling labels) as filters. Shared by the dataset picker and the design pairs, so both offer
 *  the same inputs. */
function abundanceDatasets(ctx: Parameters<typeof buildDatasetOptions>[0]): DatasetOption[] {
  const isPrimaryAbundance = (spec: PObjectSpec) =>
    isPColumnSpec(spec) &&
    spec.axesSpec.length === 2 &&
    spec.axesSpec[0].name === "pl7.app/sampleId" &&
    spec.annotations?.["pl7.app/isAbundance"] === "true" &&
    spec.annotations?.["pl7.app/abundance/normalized"] === "false" &&
    spec.annotations?.["pl7.app/abundance/isPrimary"] === "true";

  // "<dataset> / <column>", which buildDatasetOptions does not derive: it takes no label options
  // for the datasets and leaves the column's own label (e.g. "Number of Reads") out. The filters
  // it derives already read that way, so the two sit in one list.
  const labeled = deriveColumnOptions(
    ColumnsCollection(["result_pool"]).filter({ include: PRIMARY_ABUNDANCE }),
    ABUNDANCE_LABELS,
  );

  const options =
    buildDatasetOptions(ctx, {
      primary: isPrimaryAbundance,
      // Only subsets keyed by the element axis alone. Cluster abundances get none: the
      // cluster-mode per-clonotype table could not apply a cluster subset.
      filter: (spec) =>
        isPColumnSpec(spec) &&
        spec.axesSpec.length === 1 &&
        DATASET_KEY_AXES.has(spec.axesSpec[0].name),
      requireEnrichments: false,
    }) ?? [];

  return options.map((option) => {
    const label = labeled.find((o) => o.id === toColumnId(option.primary.ref))?.label;
    return label === undefined ? option : { ...option, primary: { ...option.primary, label } };
  });
}

export const platforma = BlockModelV3.create({ dataModel, kind })

  // Built even from an incomplete configuration; `argsIssues` decides whether it may run.
  .args((data) => {
    // A comparison picked for export stays in the data after the condition order changes, but
    // the analysis only computes comparisons of the current order; one it does not compute
    // would fail the run.
    const producedComparisons = new Set(listPickedComparisons(data));

    return {
      customBlockLabel: data.customBlockLabel,
      paramsLabel: labelFromParams(data),
      abundanceRef: data.abundanceRef,
      conditionColumnRef: data.conditionColumnRef,
      conditionOrder: data.conditionOrder,
      downsampling: data.downsampling,
      FilteringConfig: data.FilteringConfig,
      clonotypeDefinition: data.clonotypeDefinition,
      clonotypeAbundanceRef: data.clonotypeAbundanceRef,
      additionalEnrichmentExports: data.additionalEnrichmentExports.filter((comparison) =>
        producedComparisons.has(comparison),
      ),
      antigenControlConfig: withoutNegativeControlFlags(data.antigenControlConfig),
      enrichmentThreshold: data.enrichmentThreshold,
      pseudoCount: data.pseudoCount,
      // The subset's canonical column id, which the workflow stamps as the outputs'
      // `pl7.app/inputSubset`. Absent without a filter, so unfiltered args are unchanged.
      ...(data.filterRef !== undefined && { inputFilter: data.filterRef }),
      // With a design, the comparisons come from the plan and the workflow takes its design
      // branch. Absent otherwise, so a run without one keeps its exact args. The key is present
      // whenever a design is chosen, even where its plan is not built or is left over from
      // another design, so `argsIssues` can say so rather than the run falling back to the
      // condition column and quietly computing a classic analysis.
      ...(data.designRef !== undefined && {
        design:
          data.designPlan?.designId === designIdOf(data.designRef) ? data.designPlan : undefined,
        // the workflow reads the design again and fails the run when it no longer matches the plan
        designRef: data.designRef,
        controlThreshold: data.antigenControlConfig.controlThreshold,
        // only where some control is read by frequency, so other runs keep their exact args
        ...(data.designPlan?.scores.some((s) =>
          s.controls.some((c) => c.positions.length === 1),
        ) && {
          controlFrequencyThreshold: data.antigenControlConfig.singleControlFrequencyThreshold,
        }),
      }),
    };
  })

  .argsIssues(({ args }) => {
    const { abundanceRef, conditionColumnRef, conditionOrder, antigenControlConfig } = args;
    const issues: ArgsIssue[] = [];
    const error = (message: string) => {
      issues.push({ severity: "error", message });
    };

    if (!abundanceRef) error("Abundance is required");
    if (args.enrichmentThreshold < 0.6) error("Enrichment threshold must be ≥ 0.6");

    // A design names its own comparisons, so the condition column and the antigen settings are
    // not read and are not asked for.
    if ("design" in args) {
      if (!args.design) error("Finish the design settings");
      else if (args.design.comparisons.length === 0) error("The design gives no comparisons");
      return issues;
    }

    if (!conditionColumnRef) error("Condition column is required");
    if (!conditionOrder.length) error("Conditions are required");

    if (antigenControlConfig.antigenEnabled || antigenControlConfig.controlEnabled) {
      if (!antigenControlConfig.antigenColumnRef) error("Antigen column is required");
    }

    if (antigenControlConfig.antigenEnabled) {
      if (!antigenControlConfig.targetAntigen) error("Target antigen is required");
    }

    if (antigenControlConfig.controlEnabled) {
      if (
        !antigenControlConfig.antigenEnabled ||
        !antigenControlConfig.negativeAntigens.length ||
        antigenControlConfig.controlConditionsOrder.length < 1 ||
        antigenControlConfig.singleControlFrequencyThreshold === undefined
      )
        error("Control configuration is incomplete");
    }

    if (antigenControlConfig.sequencedLibraryEnabled) {
      if (!antigenControlConfig.sequencedLibraryAntigen) error("Library antigen is required");
    } else {
      if (conditionOrder.length <= 1) error("At least 2 conditions are required");
    }

    return issues;
  })

  // Inverse of `init` — the same fields, projected back out for template export.
  // Table state, the five graph states and the dismissed-alert key are view
  // state and never cross the boundary. `clonotypeAbundanceRef` crosses although the
  // user never picks it — the UI derives it from the `discoveredClonotypeAbundance`
  // output — because it feeds the args: a block created without it runs without it,
  // and the UI writing it on the first open changes the args of a block that has
  // already run, making it and every block below it stale.
  .templateParams((data) => ({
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
  }))
  // Primary raw abundances, each with its subset columns (e.g. Repertoire Labeling labels) as filters.
  .output("abundanceOptions", (ctx): DatasetOption[] => abundanceDatasets(ctx))
  // Every design paired with an input it runs over, as one list: the input is one choice rather
  // than two that have to agree. An input here is what the dataset picker offers in the other
  // mode, a dataset or one of its subsets, so both modes run over the same material. A pair is
  // offered only where the design's sample axis is the column's and every sample it names carries
  // abundance there, so no plan is ever built against samples with no data behind them.
  .output("designInputOptions", (ctx) => {
    const options: {
      value: string;
      label: string;
      designId: GlobalPObjectId;
      ref: PlRef;
      abundanceRef: ColumnUniversalId;
      filterRef?: ColumnUniversalId;
    }[] = [];
    // Set when the pair the block holds has stopped being offered, so the dropdown reads empty
    // for a reason the UI can state.
    let uncovered: { missing: number; total: number } | undefined;
    // Set when the design the block holds cannot be read, with the reason.
    let unreadable: string | undefined;
    const held = ctx.data.designRef && designIdOf(ctx.data.designRef);
    // What `planDesign` needs, so the UI builds the plan in the same click that changes a choice.
    const loaded: Record<string, Design> = {};
    const sampleLabels: Record<string, Record<string, string>> = {};

    // Each design is its own object in the pool. Its spec carries the sample axis; the samples it
    // names come from its contents.
    const listed = listExperimentDesigns();
    const named = deriveExperimentDesignOptions(listed);
    const designs = listed.map((design, at) => {
      const label = named[at]?.label ?? design.ref.name;
      const found = experimentDesign(design.ref);
      const name = found?.spec.annotations?.["pl7.app/label"] ?? label;
      let read: Design | undefined;
      try {
        read = readDesign(found?.getData(), design.id, name);
      } catch (e) {
        // A failed export or a schema this SDK does not know. Left out, so the others stay offered.
        if (design.id === held) unreadable = e instanceof Error ? e.message : String(e);
      }
      if (read) loaded[design.id] = read;
      return {
        ref: design.ref,
        designId: design.id,
        label,
        // `getAxisId` behind this drops an empty domain, so the design's axis and the column's
        // compare equal however each of the two was written.
        axis: experimentDesignSampleAxis(design.spec),
        // Undefined while the contents are still computing, or not readable.
        samples: read && designSamples(read.data),
      };
    });

    for (const dataset of abundanceDatasets(ctx)) {
      const abundanceRef = toColumnId(dataset.primary.ref);
      const sampleAxis = findColumn(abundanceRef)?.getSpec()?.axesSpec?.[0];
      if (!sampleAxis) continue;
      // Sample ids behind the abundance column: the same notion of "this sample has data" the
      // condition pickers use, so a design is offered over exactly the samples they see. A subset
      // narrows the elements, never the samples, so the whole dataset answers for all of its own.
      const listed = getAbundanceSamples({ ...ctx.data, abundanceRef });
      const samples = listed ? new Set(listed) : undefined;
      // The dataset itself, then each of its subsets, as the dataset picker lists them.
      const inputs = [
        { label: dataset.primary.label, filterRef: undefined },
        ...(dataset.filters ?? []).map((f) => ({
          label: f.label,
          filterRef: toColumnId(f.ref),
        })),
      ];
      for (const design of designs) {
        if (!design.axis) continue;
        if (canonicalizeAxisId(design.axis) !== canonicalizeAxisId(sampleAxis)) continue;
        // Not offered yet, and not reported uncovered either: nothing is known against it.
        if (!design.samples) continue;
        // Strict containment: every sample the design names must carry abundance here.
        const missing = samples ? design.samples.filter((s) => !samples.has(s)).length : 0;
        if (missing > 0) {
          if (design.designId === held && abundanceRef === ctx.data.abundanceRef)
            uncovered = { missing, total: design.samples.length };
          continue;
        }
        sampleLabels[abundanceRef] ??= ctx.resultPool.findLabels(sampleAxis) ?? {};
        for (const input of inputs)
          options.push({
            value: designInputValue(design.designId, abundanceRef, input.filterRef),
            label: `${design.label} / ${input.label}`,
            designId: design.designId,
            ref: design.ref,
            abundanceRef,
            ...(input.filterRef !== undefined && { filterRef: input.filterRef }),
          });
      }
    }
    return { options, uncovered, unreadable, designs: loaded, sampleLabels };
  })

  .output("sequenceColumnOptions", (ctx) => {
    const abundanceRef = ctx.data.abundanceRef;
    if (abundanceRef === undefined) return undefined;
    return getClonotypeDefinitionOptions(abundanceRef);
  })

  .output("metadataOptions", (ctx) => {
    const abundanceRef = ctx.data.abundanceRef;
    if (abundanceRef === undefined) return undefined;
    return getMetadataOptions(abundanceRef);
  })

  .output("datasetSpec", (ctx) => {
    if (ctx.data.abundanceRef) return findColumn(ctx.data.abundanceRef)?.getSpec();
    else return undefined;
  })

  /**
   * Cluster-mode only: identify the upstream per-element primary abundance (per
   * clonotype for VDJ clusters, per variant for peptide clusters) that the input
   * cluster abundance was built from. Returns undefined for clonotype/peptide
   * input or when no unique match exists.
   */
  .output("discoveredClonotypeAbundance", (ctx) => {
    const abundanceRef = ctx.data.abundanceRef;
    if (!abundanceRef) return undefined;
    const abundanceSpec = findColumn(abundanceRef)?.getSpec();
    if (!abundanceSpec) return undefined;

    // Only when the input is cluster abundance (row axis = clusterId).
    const clusterAxis = abundanceSpec.axesSpec[1];
    if (clusterAxis?.name !== "pl7.app/clusterId") return undefined;

    // Clonotype identity = clusterId axis domain minus clustering-specific keys.
    const identityKey = JSON.stringify(
      Object.entries(clusterAxis.domain ?? {})
        .filter(([k]) => !k.startsWith("pl7.app/clustering/"))
        .sort(([a], [b]) => a.localeCompare(b)),
    );

    // The per-element row axis can be a clonotype key (VDJ clusters) or a
    // variant key (peptide clusters).
    const isElementAxis = (name: string) =>
      name === "pl7.app/vdj/clonotypeKey" ||
      name === "pl7.app/vdj/scClonotypeKey" ||
      name === "pl7.app/variantKey";

    // Candidate primary, raw-count abundances keyed by sampleId × <row axis>.
    const candidates = ColumnsCollection(["result_pool"])
      .filter({ include: PRIMARY_ABUNDANCE })
      .getColumns();

    // Keep those whose row axis is a clonotype key carrying the matching identity.
    const matches = candidates.filter((column) => {
      const rowAxis = column.getSpec().axesSpec[1];
      if (!rowAxis || !isElementAxis(rowAxis.name)) return false;
      const candidateKey = JSON.stringify(
        Object.entries(rowAxis.domain ?? {}).sort(([a], [b]) => a.localeCompare(b)),
      );
      return candidateKey === identityKey;
    });

    // Exactly one is expected; anything else → no column (don't guess).
    return matches.length === 1 ? matches[0].id : undefined;
  })

  // Where the UI reads the values of the picked condition column, and of the antigen column while
  // target selection is on, for the value pickers. The values are read in the UI, through a frame
  // of each column, so a column of any storage format can be picked from.
  .output("conditionValues", (ctx) => getConditionValuesSource(ctx, ctx.data))
  .output("antigenValues", (ctx) => getAntigenValuesSource(ctx, ctx.data))

  // Samples of the abundance input: the value pickers offer only the values of these samples.
  .output("abundanceSamples", (ctx) => getAbundanceSamples(ctx.data))

  // Comparisons the condition order produces, offered for export.
  .output("comparisonOptions", (ctx) => getComparisonOptions(ctx.data))

  // Get all enrichment statistics
  .output("enrichmentStats", (ctx) => {
    const statsObj = ctx.outputs
      ?.resolve({ field: "outStats", allowPermanentAbsence: true })
      ?.getDataAsJson();
    if (!statsObj) return undefined;

    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(statsObj)) {
      if (typeof value === "string") {
        result[key + "Value"] = value;
      }
    }
    return result;
  })

  // Returns a map of results for main table
  .outputWithStatus("pt", (ctx) => {
    const pCols = getOutputColumns(ctx.outputs?.resolve("enrichmentPf"))?.getColumns();

    if (!pCols?.length) {
      return undefined;
    }

    // Pull sequence columns from result pool to show in the table
    const abundanceRef = parseRunColumn(ctx.activeArgs?.abundanceRef);
    const abundanceSpec =
      abundanceRef === undefined ? undefined : findColumn(abundanceRef)?.getSpec();
    const enrichmentAxisName = pCols[0]?.getSpec().axesSpec[0]?.name;
    const allSeqCols = abundanceSpec
      ? ColumnsCollection(["result_pool"])
          .discover({
            anchors: { main: abundanceSpec },
            include: [
              { name: [{ type: "exact", value: "pl7.app/vdj/sequence" }] },
              { name: [{ type: "exact", value: "pl7.app/sequence" }] },
            ],
            mode: "enrichment",
          })
          .getColumns()
          .filter(
            // Skip if axis doesn't match enrichment (e.g. stale results after switching input)
            (col) => col.getSpec().axesSpec[0]?.name === enrichmentAxisName,
          )
      : [];

    // Assembling feature (or centroid) amino acid sequences — visible by default
    const mainSeqCols = allSeqCols
      .filter((col) => {
        const spec = col.getSpec();
        const alphabet = spec.domain?.["pl7.app/alphabet"];
        // !== false (not === true) to also match cluster centroid sequences,
        // where clonotype-clustering deletes the isAssemblingFeature annotation
        return (
          alphabet === "aminoacid" &&
          readAnnotationJson(spec, Annotation.VDJ.IsAssemblingFeature) !== false
        );
      })
      .map((col) =>
        col.withSpecs({
          annotations: {
            "pl7.app/table/visibility": "default",
            "pl7.app/table/orderPriority": "1",
          },
        }),
      );

    // Other region sequences (CDR1, CDR2, FR1, etc.) — not shown by default, available in column picker
    const otherRegionCols = allSeqCols
      .filter(
        (col) => readAnnotationJson(col.getSpec(), Annotation.VDJ.IsAssemblingFeature) === false,
      )
      .map((col) =>
        col.withSpecs({
          annotations: { "pl7.app/table/visibility": "optional" },
        }),
      );

    // Not a parent-enrichment column as primary: those can be empty for some rows, and rows the
    // primary lacks are not shown.
    const primary =
      pCols.find((c) => !c.getSpec().name.startsWith("pl7.app/enrichment/")) ?? pCols[0];

    return createPlDataTableV3(ctx, {
      // Single primary: V3 anchors label discovery per primary column, and several
      // same-axis enrichment columns collide. They share one PFrame, so joining
      // the rest as secondary is equivalent to the old inner join among core columns.
      primaryColumns: [primary],
      columns: [...pCols.filter((c) => c !== primary), ...mainSeqCols, ...otherRegionCols],
      tableState: ctx.data.tableState,
    });
  })

  // Returns a map of results for plot
  .outputWithStatus("bubblePf", (ctx): PFrameHandle | undefined => {
    const pCols = getOutputColumns(
      ctx.outputs?.resolve({ field: "bubblePf", allowPermanentAbsence: true }),
    )?.getColumns();
    if (pCols === undefined) {
      return undefined;
    }

    return createPFrameForGraphs(ctx, toPColumns(pCols));
  })

  // Returns a list pof PCols for plot defaults
  .output("bubblePCols", (ctx) => {
    const pCols = getOutputColumns(
      ctx.outputs?.resolve({ field: "bubblePf", allowPermanentAbsence: true }),
    )?.getColumns();
    if (pCols === undefined) {
      return undefined;
    }

    return toIdsAndSpecs(pCols);
  })

  .outputWithStatus("stackedPf", (ctx): PFrameHandle | undefined => {
    const pCols = getOutputColumns(
      ctx.outputs?.resolve({ field: "stackedPf", allowPermanentAbsence: true }),
    )?.getColumns();
    if (pCols === undefined) {
      return undefined;
    }

    return createPFrameForGraphs(ctx, toPColumns(pCols));
  })

  .output("stackedPCols", (ctx) => {
    const pCols = getOutputColumns(
      ctx.outputs?.resolve({ field: "stackedPf", allowPermanentAbsence: true }),
    )?.getColumns();
    if (pCols === undefined) {
      return undefined;
    }

    return toIdsAndSpecs(pCols);
  })

  .outputWithStatus("linePf", (ctx): PFrameHandle | undefined => {
    const pCols = getOutputColumns(
      ctx.outputs?.resolve({ field: "linePf", allowPermanentAbsence: true }),
    )?.getColumns();
    if (pCols === undefined) {
      return undefined;
    }

    return createPFrameForGraphs(ctx, toPColumns(pCols));
  })

  .output("isRunning", (ctx) => ctx.outputs?.getIsReadyOrError() === false)

  .outputWithStatus("controlScatterPf", (ctx): PFrameHandle | undefined => {
    const pCols = getOutputColumns(
      ctx.outputs?.resolve({ field: "controlScatterPf", allowPermanentAbsence: true }),
    )?.getColumns();
    if (pCols === undefined) {
      return undefined;
    }

    return createPFrameForGraphs(ctx, toPColumns(pCols));
  })

  .output("controlScatterPCols", (ctx) => {
    const pCols = getOutputColumns(
      ctx.outputs?.resolve({ field: "controlScatterPf", allowPermanentAbsence: true }),
    )?.getColumns();
    if (pCols === undefined) {
      return undefined;
    }

    return toIdsAndSpecs(pCols);
  })

  .output("filteredTooMuch", (ctx) => {
    const filteredTooMuch = ctx.outputs
      ?.resolve({ field: "filteredTooMuch", allowPermanentAbsence: true })
      ?.getDataAsJson() as object;
    if (typeof filteredTooMuch === "boolean") {
      return filteredTooMuch;
    }
    return undefined;
  })

  .output(
    "modality",
    (ctx) => {
      const spec = ctx.data.abundanceRef ? findColumn(ctx.data.abundanceRef)?.getSpec() : undefined;
      if (!spec) return undefined;
      for (const ax of spec.axesSpec) {
        if (ax.name === "pl7.app/variantKey") {
          // synthetic-repertoire-profiler amplicon variants stamp
          // pl7.app/repertoire/extractionRunId on the axis; peptide-discovery
          // peptides stamp pl7.app/peptide/extractionRunId. Both share the
          // variantKey axis, so the domain is what tells them apart.
          return ax.domain?.["pl7.app/repertoire/extractionRunId"] !== undefined
            ? "amplicon"
            : "peptide";
        }
        if (ax.name === "pl7.app/vdj/clonotypeKey" || ax.name === "pl7.app/vdj/scClonotypeKey")
          return "antibody_tcr";
        // clustered abundances
        for (const key of Object.keys(ax.domain ?? {})) {
          if (key.startsWith("pl7.app/repertoire/")) return "amplicon";
          if (key.startsWith("pl7.app/peptide/")) return "peptide";
          if (key.startsWith("pl7.app/vdj/")) return "antibody_tcr";
        }
      }
      // Fallback when the input is resolved but unrecognized.
      return "antibody_tcr";
    },
    { retentive: true },
  )

  .output("parentNormalization", (ctx): ParentNormalization | undefined => {
    const anchor = ctx.data.abundanceRef;
    if (!anchor) return undefined;
    // The workflow matches the parent columns and reports the result. A run on another dataset
    // says nothing about this one, so wait until the last run is for the selected dataset.
    if (parseRunColumn(ctx.activeArgs?.abundanceRef) !== anchor) return undefined;
    const summary = (field: string) =>
      ctx.outputs
        ?.resolve({ field, allowPermanentAbsence: true })
        ?.getDataAsJson<ParentRunSummary>();
    return {
      halfMatched: ctx.outputs
        ?.resolve({ field: "parentMatch", allowPermanentAbsence: true })
        ?.getDataAsJson<ParentInput>(),
      summary: summary("parentSummary"),
      proteinSummary: summary("proteinSummary"),
    };
  })

  .title(() => "Enrichment Analysis")

  .subtitle((ctx) => ctx.data.customBlockLabel || defaultSubtitle(ctx.data))

  .sections((ctx) => {
    const sections: Array<{ type: "link"; href: `/${string}`; label: string }> = [
      { type: "link", href: "/", label: "Main" },
      { type: "link", href: "/bubble", label: "Enriched Bubble Plot" },
      { type: "link", href: "/line", label: "Frequency Line Plot" },
      { type: "link", href: "/stacked", label: "Frequency Bar Plot" },
    ];

    // Design mode: a control scatter where some control is measured by Log2FC, as classic shows
    // it only for a control with more than one condition
    if (ctx.data.designRef !== undefined) {
      if (ctx.data.designPlan?.scores.some((s) => s.controls.some((c) => c.positions.length > 1)))
        sections.push({ type: "link", href: "/scatter", label: "Control Scatter Plot" });
    } else if (ctx.data.antigenControlConfig.controlEnabled) {
      if (
        ctx.data.antigenControlConfig.controlConditionsOrder.length > 1 ||
        (ctx.data.antigenControlConfig.sequencedLibraryEnabled === true &&
          ctx.data.antigenControlConfig.controlConditionsOrder.length === 1)
      ) {
        sections.push({
          type: "link",
          href: "/scatter",
          label: "Control Scatter Plot",
        });
      }
      if (
        ctx.data.antigenControlConfig.sequencedLibraryEnabled === false &&
        ctx.data.antigenControlConfig.controlConditionsOrder.length === 1
      ) {
        sections.push({
          type: "link",
          href: "/box",
          label: "Control Box Plot",
        });
      }
    }

    return sections;
  })

  .done();
