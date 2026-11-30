<script setup lang="ts">
import type { PredefinedGraphOption } from "@milaboratories/graph-maker";
import { GraphMaker } from "@milaboratories/graph-maker";
import type { PColumnSpec } from "@platforma-sdk/model";
import { computed } from "vue";
import { useApp } from "../app";
import { dropStaleFacet } from "./dropStaleFacet";

const app = useApp();
dropStaleFacet(app.model.data.stackedState);

const defaultOptions = computed((): PredefinedGraphOption<"discrete">[] | null => {
  if (!app.model.outputs.stackedPCols) return null;

  const stackedPCols = app.model.outputs.stackedPCols;
  const getColSpec = (name: string) =>
    stackedPCols[
      stackedPCols.findIndex(
        (p) => p.spec.name === name && p.spec.annotations?.["pl7.app/vdj/isScore"] === undefined,
      )
    ].spec;

  const frequencyColSpec = getColSpec("pl7.app/frequency");
  const defaults: PredefinedGraphOption<"discrete">[] = [
    {
      inputName: "y",
      selectedSource: frequencyColSpec,
    },
    // input element axis (vdj clonotypeKey / peptide variantKey)
    {
      inputName: "secondaryGrouping",
      selectedSource: frequencyColSpec.axesSpec[0],
    },
    // pl7.app/condition
    {
      inputName: "primaryGrouping",
      selectedSource: frequencyColSpec.axesSpec[1],
    },
  ];
  // Design mode adds a path axis. Tabbed: the paths hold different positions, so they cannot
  // share an x axis, and one at a time each gets the full plot.
  const pathAxis = frequencyColSpec.axesSpec[2];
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
  (spec.axesSpec.length === 2 ||
    (spec.axesSpec.length === 3 && spec.axesSpec[2].name === "pl7.app/design/track")) &&
  spec.axesSpec[0].name === inputElementAxis.value &&
  spec.axesSpec[1].name === "pl7.app/condition" &&
  !["pl7.app/maxEnrichment", "pl7.app/maxNegControlEnrichment"].includes(spec.name);

const metaColumnPredicate = (spec: PColumnSpec) =>
  inputElementAxis.value !== undefined &&
  spec.axesSpec[0]?.name === inputElementAxis.value &&
  !spec.annotations?.["pl7.app/trace"]?.includes("clonotype-enrichment");
</script>

<template>
  <GraphMaker
    v-model="app.model.data.stackedState"
    chartType="discrete"
    :p-frame="app.model.outputs.stackedPf"
    :default-options="defaultOptions"
    :dataColumnPredicate="dataColumnPredicate"
    :meta-column-predicate="metaColumnPredicate"
  />
</template>
