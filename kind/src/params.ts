import { assertParamsObject } from "@platforma-sdk/block-kind";
import { isColumnUniversalId, isColumnValueId, isGlobalPObjectId } from "@platforma-sdk/model";
import { isBoolean, isPlainObject, isString } from "es-toolkit";
import { isArray, isNumber } from "es-toolkit/compat";
import type { PlRef } from "@platforma-sdk/model";
import type {
  AntigenControlConfig,
  BlockParams,
  DownsamplingParameters,
  FilteringConfig,
} from "./types";

/**
 * The contract at runtime, for params that arrive from a template file rather
 * than from typed code.
 *
 * Each field the contract names is read and checked; a key it does not name is
 * dropped by never being read, so it needs no rejection here. One level down,
 * `antigenControlConfig` sheds the two negative-control flags earlier versions of
 * the contract carried; see `readAntigenControlConfig`. Params written
 * against a different version of the contract are caught by the version in the
 * template entry's `{name}@{selector}` reference, not by a key-set check.
 */
export function parseInitializationParams(value: unknown): BlockParams {
  assertParamsObject(value);

  const params: Record<string, unknown> = {};
  for (const [field, { is, must }] of Object.entries(CONTRACT)) {
    const raw = value[field];
    if (raw === undefined) continue;
    if (!is(raw)) throw new Error(`'${field}' must be ${must}.`);
    params[field] = raw;
  }
  // Every value placed here passed its own field's guard, and `CONTRACT` is
  // proven exhaustive over `BlockParams` by the `satisfies` below.
  const parsed = params as BlockParams;
  if (parsed.antigenControlConfig === undefined) return parsed;
  return { ...parsed, antigenControlConfig: readAntigenControlConfig(parsed.antigenControlConfig) };
}

// ---------------------------------------------------------------------------
// Internals
// ---------------------------------------------------------------------------

type Guard<T> = (value: unknown) => value is T;

/** A guard plus how to finish the sentence "'field' must be …". */
type Check<T> = { readonly is: Guard<T>; readonly must: string };

function check<T>(is: Guard<T>, must: string): Check<T> {
  return { is, must };
}

function oneOf<T extends string>(...allowed: readonly T[]): Guard<T> {
  return (v): v is T => allowed.includes(v as T);
}

function arrayOf<T>(item: Guard<T>): Guard<T[]> {
  return (v): v is T[] => isArray(v) && v.every((e) => item(e));
}

/** Lifts a guard over a field the type declares optional. */
function optional<T>(item: Guard<T>): Guard<T | undefined> {
  return (v): v is T | undefined => v === undefined || item(v);
}

const isDownsampling: Guard<DownsamplingParameters> = (v): v is DownsamplingParameters =>
  isPlainObject(v) &&
  optional(oneOf("none", "hypergeometric"))(v.type) &&
  optional(oneOf("min", "fixed", "auto"))(v.valueChooser) &&
  optional(isNumber)(v.n);

const isFilteringConfig: Guard<FilteringConfig> = (v): v is FilteringConfig =>
  isPlainObject(v) &&
  oneOf("none", "shared", "single-sample")(v.baseFilter) &&
  isPlainObject(v.minAbundance) &&
  isBoolean(v.minAbundance.enabled) &&
  isNumber(v.minAbundance.threshold) &&
  oneOf("count", "frequency")(v.minAbundance.metric) &&
  isPlainObject(v.presentInRounds) &&
  isBoolean(v.presentInRounds.enabled) &&
  arrayOf(isColumnValueId)(v.presentInRounds.rounds) &&
  oneOf("OR", "AND")(v.presentInRounds.logic) &&
  isBoolean(v.excludeSequencedLibrary);

const isAntigenControlConfig: Guard<AntigenControlConfig> = (v): v is AntigenControlConfig =>
  isPlainObject(v) &&
  isBoolean(v.antigenEnabled) &&
  isBoolean(v.controlEnabled) &&
  optional(isColumnUniversalId)(v.antigenColumnRef) &&
  optional(isColumnValueId)(v.targetAntigen) &&
  arrayOf(isColumnValueId)(v.negativeAntigens) &&
  isNumber(v.controlThreshold) &&
  isNumber(v.singleControlFrequencyThreshold) &&
  arrayOf(isColumnValueId)(v.controlConditionsOrder) &&
  isBoolean(v.sequencedLibraryEnabled) &&
  optional(isColumnValueId)(v.sequencedLibraryAntigen);

/**
 * The antigen and control configuration without the negative-control flags.
 *
 * Templates exported while `hasSingleConditionNegativeControl` and
 * `hasMultiConditionNegativeControl` were part of the contract still carry them.
 * They are dropped here, unchecked, so such a template still creates a block and
 * the flags reach neither its data nor its args.
 */
function readAntigenControlConfig(config: AntigenControlConfig): AntigenControlConfig {
  const {
    hasSingleConditionNegativeControl: _single,
    hasMultiConditionNegativeControl: _multi,
    ...rest
  } = config as AntigenControlConfig & Record<string, unknown>;
  return rest;
}

const isPlRef: Guard<PlRef> = (v): v is PlRef =>
  isPlainObject(v) && v.__isRef === true && isString(v.blockId) && isString(v.name);

function recordOf<T>(item: Guard<T>): Guard<Record<string, T>> {
  return (v): v is Record<string, T> => isPlainObject(v) && Object.values(v).every((e) => item(e));
}

const COLUMN_ID = "a column id of another block's output";
const OUTPUT_ID = "the result-pool id of another block's output";
const VALUE_IDS = "an array of column value ids";

/**
 * The contract, field by field, at runtime.
 *
 * The `satisfies` clause is the drift guard: it demands an entry for every key
 * `BlockParams` declares, and types each guard against that key's own type. Add
 * a field to the contract and this stops compiling until the check exists —
 * which matters here because every field is optional, so a parser that simply
 * forgot one would otherwise return a valid `BlockParams` and say nothing.
 */
const CONTRACT = {
  abundanceRef: check(isGlobalPObjectId, OUTPUT_ID),
  filterRef: check(isGlobalPObjectId, OUTPUT_ID),
  clonotypeAbundanceRef: check(isGlobalPObjectId, OUTPUT_ID),

  conditionColumnRef: check(isColumnUniversalId, COLUMN_ID),
  conditionOrder: check(arrayOf(isColumnValueId), VALUE_IDS),
  clonotypeDefinition: check(arrayOf(isColumnUniversalId), "an array of column ids"),
  downsampling: check(
    isDownsampling,
    "an object of optional type / valueChooser / n downsampling settings",
  ),
  FilteringConfig: check(isFilteringConfig, "a filtering configuration object"),
  antigenControlConfig: check(
    isAntigenControlConfig,
    "an antigen and control configuration object",
  ),
  enrichmentThreshold: check(isNumber, "a number"),
  pseudoCount: check(isNumber, "a number"),
  additionalEnrichmentExports: check(arrayOf(isString), "an array of strings"),

  inputMode: check(oneOf("dataset", "design"), '"dataset" or "design"'),
  designRef: check(isPlRef, "a reference to another block's output"),
  designControlMode: check(oneOf("none", "pooled"), '"none" or "pooled"'),
  designControlEnds: check(arrayOf(isString), "an array of strings"),
  designTargetPieces: check(recordOf(isString), "an object of strings"),
  designThresholdMode: check(oneOf("global", "endpoint"), '"global" or "endpoint"'),
  designThresholds: check(recordOf(isNumber), "an object of numbers"),
  designPlan: check(
    (v): v is Record<string, unknown> => isPlainObject(v),
    "the design plan object",
  ),

  customBlockLabel: check(isString, "a string"),
} satisfies { [K in keyof BlockParams]-?: Check<NonNullable<BlockParams[K]>> };
