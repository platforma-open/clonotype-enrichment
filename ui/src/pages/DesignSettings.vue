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
  PlBtnGhost,
  PlBtnGroup,
  PlCheckboxGroup,
  PlDropdown,
  PlNumberField,
} from "@platforma-sdk/ui-vue";
import { computed } from "vue";
import { useApp } from "../app";
import { useDesignPlan } from "./designPlan";
import EnrichmentThreshold from "./EnrichmentThreshold.vue";

const app = useApp();
const { view, setDesignData, planOutdated } = useDesignPlan();

/** One checkbox per end point, control or not, so a control can be unticked again. A control only
 *  counts within its own comparison, so the end points are offered one comparison at a time;
 *  two panels over separate material would otherwise read as one list of interchangeable ticks.
 *  An end point in two comparisons gets a tick in each, and each tick holds for its own. */
const ends = computed(() => view.value?.plan?.ends ?? []);
const endGroups = computed(() => {
  type Group = { tensor: string; name: string; options: { value: string; label: string }[] };
  const groups = new Map<string, Group>();
  for (const { key, name, comparison, tensor } of ends.value) {
    const group = groups.get(tensor) ?? { tensor, name: comparison, options: [] };
    group.options.push({ value: key, label: name });
    groups.set(tensor, group);
  }
  return [...groups.values()];
});
/** A cutoff is the end point's own, whichever comparisons it is in, so it is asked once. An end
 *  point that is a control in one comparison and a target in another has two defaults until it
 *  is given its own value, and the field says both. */
const cutoffEnds = computed(() =>
  ends.value
    // a frequency control has no Log2FC to cut; its cutoff is the frequency one below
    .filter((e) => !e.presence)
    .filter((e, i, kept) => kept.findIndex((x) => x.end === e.end) === i)
    .map((e) => {
      const roles = new Set(ends.value.filter((x) => x.end === e.end).map((x) => x.role));
      return { ...e, control: roles.has("control"), target: roles.has("target") };
    }),
);

const controlEnds = computed({
  get: () => app.model.data.designControlEnds ?? [],
  set: (v: string[]) => setDesignData({ designControlEnds: v }),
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

/** A ticked control nothing measures is read by frequency, with classic mode's own field. */
const frequencyControl = computed(
  () =>
    controlMode.value === "pooled" && ends.value.some((e) => e.presence && e.role === "control"),
);
const controlFrequency = computed({
  get: () => app.model.data.antigenControlConfig.singleControlFrequencyThreshold,
  set: (v: number | undefined) =>
    (app.model.data.antigenControlConfig = {
      ...app.model.data.antigenControlConfig,
      singleControlFrequencyThreshold: v ?? 0.01,
    }),
});

/** No control at all, or the ticked end points as negative controls of every target. */
const controlMode = computed({
  get: () => designControlMode(app.model.data),
  set: (v: DesignControlMode) => setDesignData({ designControlMode: v }),
});
const controlModeOptions = [
  { value: "none" as const, label: "No controls" },
  { value: "pooled" as const, label: "Negative controls" },
];

function setTarget(partition: string, value: string | undefined) {
  const next = { ...(app.model.data.designTargetPieces ?? {}) };
  if (value === undefined) delete next[partition];
  else next[partition] = value;
  setDesignData({ designTargetPieces: next });
}

/** One cutoff for the run, or one per end point. The run's own field stays in the main settings. */
const thresholdMode = computed({
  get: () => app.model.data.designThresholdMode ?? "global",
  set: (v: DesignThresholdMode) => setDesignData({ designThresholdMode: v }),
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
  setDesignData({ designThresholds: next });
}

const questions = computed(() => view.value?.questions ?? []);
</script>

<template>
  <PlAlert v-if="planOutdated" type="info" icon>
    The design or its sample names changed since these settings were made. The run uses the plan as
    it was until you update it.
    <PlBtnGhost @click="setDesignData({})">Update plan</PlBtnGhost>
  </PlAlert>

  <template v-if="endGroups.length > 0">
    <PlBtnGroup v-model="controlMode" :options="controlModeOptions" label="Control" :compact="true">
      <template #tooltip>
        Enables specificity analysis by comparing your target against control end points.<br /><br />
        You can select multiple negative controls (e.g. irrelevant antigens). The analysis
        calculates enrichment for each one independently, the highest Log2FC between any two of its
        rounds, and takes the <strong>maximum value</strong> found across all controls. A sequence
        that clears both its own cutoff and the control cutoff there is called non-specific, and one
        that clears only the control cutoff a negative control. The enrichment numbers themselves
        are left as they are, so you can see both what a sequence did and whether its controls
        explain it.<br /><br />
        Every ticked end point is a control of every target in its comparison. Rounds a control
        shares with the target are left out of it, so a control in the target's own arm is read from
        where the two part.
      </template>
    </PlBtnGroup>
    <PlCheckboxGroup
      v-for="group in controlMode === 'pooled' ? endGroups : []"
      :key="group.tensor"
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
    <PlNumberField
      v-if="frequencyControl"
      v-model="controlFrequency"
      label="Control frequency threshold"
      :min-value="0"
      :max-value="1"
      :step="0.01"
    >
      <template #tooltip>
        A control sequenced once, with no baseline to measure it against, says what sticks by how
        often a sequence is in it. A sequence at or above this frequency there counts as present in
        the control, as one above the control threshold does.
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
      cutoff. Until you set one, a target uses the enrichment threshold and a control the control
      threshold. A control's cutoff is the Log2FC at which it counts as present, which decides
      whether a sequence is specific or not. An end point that is both uses one value for both.
    </template>
  </PlBtnGroup>
  <EnrichmentThreshold v-if="thresholdMode === 'global'" />
  <template v-else>
    <PlNumberField
      v-for="e in cutoffEnds"
      :key="e.end"
      :model-value="
        app.model.data.designThresholds?.[e.end] ??
        (e.target && e.control
          ? undefined
          : e.control
            ? controlThreshold
            : app.model.data.enrichmentThreshold)
      "
      :placeholder="
        e.target && e.control
          ? `${app.model.data.enrichmentThreshold} as target, ${controlThreshold} as control`
          : undefined
      "
      :label="
        e.target && e.control
          ? `${e.name} (target and control)`
          : e.control
            ? `${e.name} (control)`
            : e.name
      "
      :min-value="e.control ? 0 : 0.6"
      :step="0.1"
      @update:model-value="(v: number | undefined) => setThreshold(e.end, v)"
    />
  </template>

  <PlAlert v-if="view?.error" type="warn" icon>{{ view.error }}</PlAlert>
</template>
