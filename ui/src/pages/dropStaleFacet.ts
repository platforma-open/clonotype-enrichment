/**
 * Plots saved while the paths were facetted keep that setting beside the tab one, so the same axis
 * splits the plot twice. Splitting by one axis both ways is never meant, so the facet goes. Runs
 * once per plot: after it the stored state holds no facet to clear.
 */
type PlotState = {
  optionsState?: {
    components?: Record<string, { selectorStates?: { selectedSource?: string }[] }>;
  };
};

export function dropStaleFacet(state: unknown): void {
  const components = (state as PlotState | undefined)?.optionsState?.components;
  const facet = components?.facetBy?.selectorStates;
  const tab = components?.tabBy?.selectorStates;
  if (!facet?.length || !tab?.length) return;
  if (facet[0].selectedSource === tab[0].selectedSource) facet.length = 0;
}
