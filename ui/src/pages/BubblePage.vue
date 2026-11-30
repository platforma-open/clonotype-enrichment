<script setup lang="ts">
import type { PredefinedGraphOption } from "@milaboratories/graph-maker";
import { GraphMaker } from "@milaboratories/graph-maker";
import type { PColumnSpec } from "@platforma-sdk/model";
import { computed } from "vue";
import { useApp } from "../app";
import { dropStaleFacet } from "./dropStaleFacet";

const app = useApp();
dropStaleFacet(app.model.data.bubbleState);

const defaultOptions = computed((): PredefinedGraphOption<"bubble">[] | null => {
  if (!app.model.outputs.bubblePCols) return null;

  const bubblePCols = app.model.outputs.bubblePCols;

  const getColSpec = (name: string) =>
    bubblePCols[
      bubblePCols.findIndex(
        (p) => p.spec.name === name && p.spec.annotations?.["pl7.app/vdj/isScore"] === undefined,
      )
    ].spec;

  const enrichmentCol = getColSpec("pl7.app/enrichment");
  const frequencyCol = getColSpec("pl7.app/numerator-frequency");

  const defaults: PredefinedGraphOption<"bubble">[] = [
    {
      inputName: "x",
      selectedSource: enrichmentCol.axesSpec[0],
    },
    {
      inputName: "y",
      selectedSource: enrichmentCol.axesSpec[1],
    },
    // A third axis where there is something to split by: the baseline in classic mode, the path
    // in a design with several. Tabbed, so each part gets the full plot.
    ...(enrichmentCol.axesSpec.length > 2
      ? [{ inputName: "tabBy" as const, selectedSource: enrichmentCol.axesSpec[2] }]
      : []),
    {
      inputName: "valueColor",
      selectedSource: enrichmentCol,
    },
    {
      inputName: "valueSize",
      selectedSource: frequencyCol,
    },
    {
      inputName: "tooltipContent",
      selectedSource: enrichmentCol.axesSpec[0],
    },
  ];
  return defaults;
});

const inputElementAxis = computed(() => {
  const spec = app.model.outputs.datasetSpec;
  if (spec?.axesSpec !== undefined && spec.axesSpec.length >= 2) {
    return spec.axesSpec[1].name;
  }
  return undefined;
});

const dataColumnPredicate = (spec: PColumnSpec) =>
  inputElementAxis.value !== undefined &&
  // classic facets by baseline condition, a design by path where it has more than one
  (spec.axesSpec[1]?.name === "pl7.app/design/comparisonName" ||
    (spec.axesSpec.length === 3 && spec.axesSpec[2].name === "pl7.app/Baseline-condition")) &&
  !["pl7.app/maxEnrichment", "pl7.app/maxNegControlEnrichment"].includes(spec.name);

const metaColumnPredicate = (spec: PColumnSpec) =>
  inputElementAxis.value !== undefined &&
  spec.axesSpec[0]?.name === inputElementAxis.value &&
  !spec.annotations?.["pl7.app/trace"]?.includes("clonotype-enrichment");
</script>

<template>
  <GraphMaker
    v-model="app.model.data.bubbleState"
    chartType="bubble"
    :p-frame="app.model.outputs.bubblePf"
    :defaultOptions="defaultOptions"
    :dataColumnPredicate="dataColumnPredicate"
    :meta-column-predicate="metaColumnPredicate"
  />
</template>
