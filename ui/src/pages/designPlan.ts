import type { BlockData } from "@platforma-open/milaboratories.clonotype-enrichment.model";
import { designIdOf, planDesign } from "@platforma-open/milaboratories.clonotype-enrichment.model";
import { canonicalizeJson } from "@platforma-sdk/model";
import { computed, shallowRef, watchEffect } from "vue";
import { useApp } from "../app";

/**
 * The design plan, built here from what `designInputOptions` reads out of the pool. `designPlan`
 * reaches args, so it is written only by `setDesignData`, in the handler of a person's change:
 * a watcher writing it would stale the block on every upstream rename and race between clients.
 */
export function useDesignPlan() {
  const app = useApp();

  // The output reads undefined while the model rebuilds it after each change; a click then must
  // still find the design. Kept in a local ref, never in `data`.
  const source = shallowRef(app.model.outputs.designInputOptions);
  watchEffect(() => {
    const next = app.model.outputs.designInputOptions;
    if (next !== undefined) source.value = next;
  });

  const planFor = (data: BlockData) => {
    const design = data.designRef && source.value?.designs[designIdOf(data.designRef)];
    if (!design || !data.abundanceRef) return undefined;
    return planDesign(design, source.value?.sampleLabels[data.abundanceRef] ?? {}, data);
  };

  /** Questions, error and plan for the choices as they stand. Display only. */
  const view = computed(() => planFor(app.model.data));

  // As stored: a JSON round trip drops undefined fields and leaves no shared references.
  const plain = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

  /** Applies a person's change to the design settings together with the plan it makes. */
  function setDesignData(patch: Partial<BlockData>) {
    const plan = planFor({ ...app.model.data, ...patch })?.plan;
    Object.assign(app.model.data, patch, { designPlan: plain(plan) });
  }

  /** The design or the sample names changed upstream since the plan was written. While an upstream
   *  block computes, its sample labels are missing and every name would read as changed. */
  const planOutdated = computed(() => {
    const abundanceRef = app.model.data.abundanceRef;
    const labels = abundanceRef && source.value?.sampleLabels[abundanceRef];
    if (!labels || Object.keys(labels).length === 0) return false;
    const plan = view.value?.plan;
    const held = app.model.data.designPlan;
    return (
      plan !== undefined && (!held || canonicalizeJson(plain(plan)) !== canonicalizeJson(held))
    );
  });

  return { source, view, setDesignData, planOutdated };
}
