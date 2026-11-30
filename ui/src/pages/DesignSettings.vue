<script setup lang="ts">
// Settings shown instead of the condition / antigen settings when a design is
// selected (draft). Everything the design answers is not asked: the design is
// planned whole, so what is left is the controls, the cutoff and, where
// trajectories end in different pieces of one separation, the target piece.
import type {
  DesignControlMode,
  DesignThresholdMode,
} from "@platforma-open/milaboratories.clonotype-enrichment.model";
import { designControlMode } from "@platforma-open/milaboratories.clonotype-enrichment.model";
import {
  PlAccordionSection,
  PlAlert,
  PlBtnGroup,
  PlCheckboxGroup,
  PlDropdown,
  PlNumberField,
} from "@platforma-sdk/ui-vue";
import { computed, shallowRef, watchEffect } from "vue";
import { useApp } from "../app";
import EnrichmentThreshold from "./EnrichmentThreshold.vue";

const app = useApp();
const view = computed(() => app.model.outputs.designView);

/**
 * `designView` is an output, so it reads as undefined for as long as the model takes to rebuild
 * it, and every setting here is a change that triggers a rebuild. Taken straight, the fields would
 * empty out on each click and come back when the output lands. These keep the last list the model
 * gave: the settings stay put, and are replaced the moment a new list arrives.
 */
function sticky<T>(pick: () => readonly T[] | undefined) {
  const last = shallowRef<readonly T[]>([]);
  watchEffect(() => {
    const next = pick();
    if (next !== undefined) last.value = next;
  });
  return last;
}

/** One checkbox per end point, control or not, so a control can be unticked again. A control only
 *  subtracts within its own comparison, so the end points are offered one comparison at a time;
 *  two panels over separate material would otherwise read as one list of interchangeable ticks. */
const ends = sticky(() => view.value?.plan?.ends);
const endGroups = computed(() => {
  const groups = new Map<string, { value: string; label: string }[]>();
  for (const { end, name, comparison } of ends.value)
    groups.set(comparison, [...(groups.get(comparison) ?? []), { value: end, label: name }]);
  return [...groups].map(([name, options]) => ({ name, options }));
});

const controlEnds = computed({
  get: () => app.model.data.designControlEnds ?? [],
  set: (v: string[]) => (app.model.data.designControlEnds = v),
});

/** The run's control cutoff. Design mode shares the field classic mode keeps in its own settings. */
const controlThreshold = computed({
  get: () => app.model.data.antigenControlConfig.controlThreshold,
  set: (v: number | undefined) =>
    (app.model.data.antigenControlConfig = {
      ...app.model.data.antigenControlConfig,
      controlThreshold: v ?? 1.0,
    }),
});

/** No control at all, or the ticked end points taken together as the background to subtract. */
const controlMode = computed({
  get: () => designControlMode(app.model.data),
  set: (v: DesignControlMode) => (app.model.data.designControlMode = v),
});
const controlModeOptions = [
  { value: "none" as const, label: "No controls" },
  { value: "pooled" as const, label: "Negative controls" },
];

function setTarget(partition: string, value: string | undefined) {
  const next = { ...(app.model.data.designTargetPieces ?? {}) };
  if (value === undefined) delete next[partition];
  else next[partition] = value;
  app.model.data.designTargetPieces = next;
}

/** One cutoff for the run, or one per end point. The run's own field stays in the main settings. */
const thresholdMode = computed({
  get: () => app.model.data.designThresholdMode ?? "global",
  set: (v: DesignThresholdMode) => (app.model.data.designThresholdMode = v),
});
const thresholdModeOptions = [
  { value: "global" as const, label: "Global" },
  { value: "endpoint" as const, label: "Per end point" },
];

/** The per end point list already holds a field for every control, so the run-wide one would be a
 *  second place to set the same number. Hidden the way the run-wide enrichment cutoff is. */
const perEndControls = computed(
  () => thresholdMode.value === "endpoint" && ends.value.some((e) => e.role === "control"),
);

function setThreshold(end: string, value: number | undefined) {
  const next = { ...(app.model.data.designThresholds ?? {}) };
  if (value === undefined) delete next[end];
  else next[end] = value;
  app.model.data.designThresholds = next;
}

/** The target-fraction questions blink with everything else, so they are kept the same way. */
const questions = sticky(() => view.value?.questions);
</script>

<template>
  <template v-if="endGroups.length > 0">
    <PlBtnGroup v-model="controlMode" :options="controlModeOptions" label="Control" :compact="true">
      <template #tooltip>
        Enables specificity analysis by comparing your target against control end points.<br /><br />
        You can select multiple negative controls (e.g. irrelevant antigens). The analysis
        calculates enrichment for each one independently and takes the
        <strong>maximum value</strong> found across all controls. A sequence that clears the control
        cutoff there is called non-specific; the enrichment numbers themselves are left as they are,
        so you can see both what a sequence did and whether its controls explain it.
      </template>
    </PlBtnGroup>
    <PlCheckboxGroup
      v-for="group in controlMode === 'pooled' ? endGroups : []"
      :key="group.name"
      v-model="controlEnds"
      :options="group.options"
      :label="endGroups.length > 1 ? `Control end points, ${group.name}` : 'Control end points'"
    />
    <PlNumberField
      v-if="controlMode === 'pooled' && !perEndControls"
      v-model="controlThreshold"
      label="Control threshold"
      :min-value="0"
      :step="0.1"
    >
      <template #tooltip>
        The Log2FC a control has to reach before it counts as present, which is what makes a
        sequence non-specific rather than antigen-specific. Set the enrichment cutoff per end point
        to give each control one of its own.
      </template>
    </PlNumberField>
  </template>

  <PlDropdown
    v-for="q in questions"
    :key="q.partition"
    :model-value="app.model.data.designTargetPieces?.[q.partition]"
    :options="q.options"
    :label="q.label"
    required
    @update:model-value="(v: string | undefined) => setTarget(q.partition, v)"
  />

  <PlBtnGroup
    v-if="ends.length > 1"
    v-model="thresholdMode"
    :options="thresholdModeOptions"
    label="Enrichment cutoff"
    :compact="true"
  >
    <template #tooltip>
      The cutoff is the Log2FC a sequence has to reach to count as enriched. End points can run
      through a different number of rounds, or start from a different baseline, so the same fold
      change does not mean the same thing in all of them. Per end point gives each one its own
      cutoff, each starting at the global one until you change it. A control end point holds one
      too: it is the Log2FC at which that control counts as present, which decides whether a
      sequence is specific or not.
    </template>
  </PlBtnGroup>
  <EnrichmentThreshold v-if="thresholdMode === 'global'" />
  <template v-else>
    <PlNumberField
      v-for="e in ends"
      :key="e.end"
      :model-value="
        app.model.data.designThresholds?.[e.end] ??
        (e.role === 'control' ? controlThreshold : app.model.data.enrichmentThreshold)
      "
      :label="e.role === 'control' ? `${e.name} (control)` : e.name"
      :min-value="e.role === 'control' ? 0 : 0.6"
      :step="0.1"
      @update:model-value="(v: number | undefined) => setThreshold(e.end, v)"
    />
  </template>

  <PlAlert v-if="view?.error" type="warn" icon>{{ view.error }}</PlAlert>
</template>
