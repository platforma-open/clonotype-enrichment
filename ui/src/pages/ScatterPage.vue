<script setup lang="ts">
import type { PredefinedGraphOption } from "@milaboratories/graph-maker";
import { GraphMaker } from "@milaboratories/graph-maker";
import type { PColumnSpec } from "@platforma-sdk/model";
import { computed } from "vue";
import { useApp } from "../app";
import { dropStaleFacet } from "./dropStaleFacet";

const app = useApp();
dropStaleFacet(app.model.data.scatterState);

const defaultOptions = computed((): PredefinedGraphOption<"scatterplot-umap">[] | null => {
  if (!app.model.outputs.controlScatterPCols) return null;

  const controlScatterPCols = app.model.outputs.controlScatterPCols;
  const getColSpec = (name: string) => {
    const idx = controlScatterPCols.findIndex((p) => p.spec.name === name);
    return idx !== -1 ? controlScatterPCols[idx].spec : undefined;
  };

  const maxEnrichmentSpec = getColSpec("pl7.app/maxEnrichment");
  const negSignalSpec = getColSpec("pl7.app/maxNegControlEnrichment");
  const bindingSpecificitySpec = getColSpec("pl7.app/vdj/bindingSpecificity");
  const frequencySpec = getColSpec("pl7.app/frequency");

  if (!maxEnrichmentSpec || !negSignalSpec || !bindingSpecificitySpec || !frequencySpec)
    return null;

  const defaults: PredefinedGraphOption<"scatterplot-umap">[] = [
    {
      inputName: "x",
      selectedSource: negSignalSpec,
    },
    {
      inputName: "y",
      selectedSource: maxEnrichmentSpec,
    },
    {
      inputName: "grouping",
      selectedSource: bindingSpecificitySpec,
    },
    {
      inputName: "size",
      selectedSource: frequencySpec,
    },
    {
      inputName: "tooltipContent",
      selectedSource: frequencySpec.axesSpec[0],
    },
  ];
  // Tabbed by path, like every other plot.
  const pathAxis = frequencySpec.axesSpec[2];
  if (pathAxis) defaults.push({ inputName: "tabBy", selectedSource: pathAxis });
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
  (spec.axesSpec.length === 1 || spec.axesSpec[1]?.name === "pl7.app/design/score") &&
  spec.axesSpec[0].name === inputElementAxis.value &&
  spec.annotations?.["pl7.app/toPlot"] === "true";

const metaColumnPredicate = (spec: PColumnSpec) =>
  inputElementAxis.value !== undefined &&
  spec.axesSpec[0]?.name === inputElementAxis.value &&
  !spec.annotations?.["pl7.app/trace"]?.includes("clonotype-enrichment");
</script>

<template>
  <GraphMaker
    v-model="app.model.data.scatterState"
    chartType="scatterplot-umap"
    :p-frame="app.model.outputs.controlScatterPf"
    :default-options="defaultOptions"
    :data-column-predicate="dataColumnPredicate"
    :meta-column-predicate="metaColumnPredicate"
  />
</template>
