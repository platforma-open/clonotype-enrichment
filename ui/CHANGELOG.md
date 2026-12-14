# @platforma-open/milaboratories.clonotype-enrichment.ui

## 5.1.0

### Patch Changes

- f4648f1: Update the block SDK to 1.97.
- Updated dependencies [f61905b]
- Updated dependencies [f4648f1]
  - @platforma-open/milaboratories.clonotype-enrichment.model@5.1.0

## 5.0.6

### Patch Changes

- @platforma-open/milaboratories.clonotype-enrichment.model@5.0.6

## 5.0.5

### Patch Changes

- fce9d8b: Compute every design end point as classic mode computes its target: the arm and its library as the track, filters on the end point's own path, controls as negative antigens, and classic's stats and plot rules; drop the fraction preference comparisons and the automatic sort-fraction controls
- b471bd6: Facet the enrichment bubble, frequency line and frequency bar plots instead of tabbing them, with each facet keeping its own axes
- e3f7aea: Update @milaboratories/graph-maker to 1.11.2
- Updated dependencies [fce9d8b]
- Updated dependencies [e544394]
- Updated dependencies [b471bd6]
- Updated dependencies [e3f7aea]
  - @platforma-open/milaboratories.clonotype-enrichment.model@5.0.5

## 5.0.4

### Patch Changes

- 4dc68e5: Drop the unused negative-control flags from the block data

  `antigenControlConfig.hasSingleConditionNegativeControl` and
  `hasMultiConditionNegativeControl` only mirrored the picked control conditions and nothing read
  them, but they were part of the args. Opening a block created from a template could rewrite them,
  which made an already calculated block and every block below it stale without changing any
  result. They are no longer stored, sent to the workflow or exported to templates; the kind no
  longer requires them and drops them from templates that still carry them.

- Updated dependencies [4dc68e5]
  - @platforma-open/milaboratories.clonotype-enrichment.model@5.0.4

## 5.0.3

### Patch Changes

- Updated dependencies [455c858]
  - @platforma-open/milaboratories.clonotype-enrichment.model@5.0.3

## 5.0.2

### Patch Changes

- Updated dependencies [b76a50b]
  - @platforma-open/milaboratories.clonotype-enrichment.model@5.0.2

## 5.0.1

### Patch Changes

- 79ab046: Compute the block label without the UI

  The trace label is now built by the workflow from the native labels of the
  clonotype-definition columns plus the conditions, target antigen and filtering mode,
  named after the block ("Enrichment Analysis (...)"). Opening the block no longer changes
  its arguments, and a block that was never opened still gets a meaningful label. The
  subtitle shows the result-pool labels of the clonotype-definition columns. Existing blocks
  show as stale once after the update. The
  init-params contract no longer carries `defaultBlockLabel`; templates that still contain
  it keep loading.

- Updated dependencies [79ab046]
  - @platforma-open/milaboratories.clonotype-enrichment.model@5.0.1

## 5.0.0

### Major Changes

- 2a47627: Columns are stored by their result-pool column ids: the abundance and its subset, the condition and antigen columns, the clonotype-definition columns and, in cluster mode, the per-clonotype abundance. The picked conditions, rounds, control conditions and antigens are stored as column value references of the condition and antigen columns, so the block that produced the metadata knows which of its values this block uses. The model finds columns and builds the options of every column picker through the column collection API instead of the deprecated result pool API, and the workflow takes every column through a column bundle. The condition and antigen value pickers read the values of the picked columns in the UI, through a frame of each column, so a metadata column stored in any format can be picked from.
  Opening a project created before this change keeps its abundance and subset, and clears its condition and antigen columns and the values picked in them — conditions, rounds, target, negative controls, control conditions and library — since they were stored by ids anchored to the abundance column and as plain values, which name no producing block; they have to be picked again before the block runs. Clonotype-definition columns, stored by anchored ids too, are cleared as well: until they are picked again, each clonotype of the input is its own clonotype, as when none were picked. The initialization params of the kind carry the same ids and references, so templates made for an earlier version of the kind cannot be applied.
  A block whose configuration is incomplete still derives its args, and its run is blocked with the reasons listed (abundance, condition column, conditions, enrichment threshold, antigen column, target, control setup, library antigen); a desktop app that does not support such run checks refuses to open the block.
  Conditions, control conditions, antigens and exported comparisons that are no longer available stay selected and are marked as not available instead of being removed silently, with a tooltip naming the block that was to provide them, as a link to it, and what went wrong, and comparisons the current condition order does not produce are left out of the run.

### Patch Changes

- Updated dependencies [2a47627]
  - @platforma-open/milaboratories.clonotype-enrichment.model@5.0.0

## 4.4.0

### Minor Changes

- 17a94b1: Parent-normalized enrichment and measurement error for designed libraries. When the dataset carries a mutation count and a parent link, every enrichment also gets a value relative to the variant's own parent. When a nucleotide dataset links to its proteins, the block pools reads to the protein level and reports an error for each value, from read counts and from the scatter of synonymous variants.

### Patch Changes

- Updated dependencies [17a94b1]
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.4.0

## 4.3.0

### Minor Changes

- 4675981: Update the SDK and accept a subset filter (e.g. a Repertoire Labeling label or Lead Selection picks) with the input abundance. The dataset list is built with buildDatasetOptions (requireEnrichments: false). The subset restricts the input before the analysis, so frequencies and enrichment are computed within the subset and differ from a full-data run. Outputs of a subset run carry pl7.app/inputSubset in their domain and a trace rooted in the subset, so their labels name it. Unfiltered runs are unchanged.

### Patch Changes

- Updated dependencies [4675981]
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.3.0

## 4.2.2

### Patch Changes

- c1fdf8e: Fix missing frequency and pairwise enrichment columns in the main table: give each column a condition / comparison domain so the table does not collapse them as duplicates
- Updated dependencies [c1fdf8e]
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.2.2

## 4.1.6

### Patch Changes

- Updated dependencies [d4d80f0]
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.2.1

## 4.1.5

### Patch Changes

- Updated dependencies [fba70c5]
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.2.0

## 4.1.4

### Patch Changes

- f7d8d43: Switch the Control Scatter page to the `scatterplot-umap` chart type and migrate the saved chart state to it (data model `v2`).

  The page's `chartType` changed from `scatterplot` to `scatterplot-umap`. GraphMaker discards a persisted `optionsState` whose `type` doesn't match the `chartType` prop, but keeps `usedDefaultOptions` — which then reads as "the user cleared these inputs on purpose" and permanently suppresses re-applying the defaults, so the page came up with no grouping, size or tooltip content and no way to recover from the UI.

  The migration retags `optionsState.type` and drops the `shape` input, which `scatterplot-umap` does not have. Everything else — the selected sources, filters, layer settings, palettes, title and zoom — is preserved, and `usedDefaultOptions` stays valid because the page's default options did not change with the chart type. The block is named explicitly so it gets a version bump and releases.

- Updated dependencies [f7d8d43]
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.1.3

## 4.1.3

### Patch Changes

- 7b129c4: SDK Update
- Updated dependencies [7b129c4]
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.1.2

## 4.1.2

### Patch Changes

- eb76053: MILAB-6564: use the `bright` default palette on the Lines page. Also update graph-maker to 1.6.1 and refresh SDK dependencies via `upgrade-sdk` (includes the block structurer migration). The block is named explicitly so it gets a version bump and releases — the automatic cascade from sub-packages is no longer reliable.

## 4.1.1

### Patch Changes

- bbd32b9: Adapt block to DMS datasets, SDK update
- Updated dependencies [bbd32b9]
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.1.1

## 4.1.0

### Minor Changes

- bb094bd: Add per-clonotype Max Frequency export for cluster input. When the input is cluster abundance, the block identifies the upstream per-clonotype primary abundance (matched by the clonotype identity the cluster's `clusterId` axis carries) and computes each clonotype's maximum frequency across target rounds (library round and negative controls excluded), using the same downsampling and frequency definition as the cluster-level frequencies. Exported on the clonotype-key axis as a `pl7.app/maxFrequency` score for ranking in Lead Selection. No column is produced for clonotype/peptide input.

### Patch Changes

- Updated dependencies [bb094bd]
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.1.0

## 4.0.4

### Patch Changes

- 91a001a: Migrate block onto the structurer (block-tools 2.11.1) — full SDK upgrade through workflow-tengo 6, tengo-builder 4, model/ui-vue 1.79.15. Tooling/layout only; no behavior change.
- Updated dependencies [91a001a]
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.0.4

## 4.0.3

### Patch Changes

- ede4434: update dependencies
- 5b9c1c3: New Changeset
- Updated dependencies [ede4434]
- Updated dependencies [5b9c1c3]
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.0.3

## 4.0.2

### Patch Changes

- c7e0c1f: migrate to block model v3
- Updated dependencies [c7e0c1f]
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.0.2

## 4.0.1

### Patch Changes

- 6b6613c: Derive sampleIds from the abundance column's partition keys instead of walking
  the trace to the upstream Samples & Data dataset PColumn and reading its
  `pl7.app/axisKeys/0` annotation. For `MultiplexedFastq` datasets that
  annotation carries `sampleGroupId` values, not `sampleId`, which broke the
  metadata filter in `MainPage.vue` and left the Condition Order panel empty.

  Sort condition values with natural (numeric-aware) ordering so condition lists
  like `1, 2, ..., 10, 11` appear in numeric order instead of lexicographic
  `1, 10, 11, ..., 2, 20`. Uses `String.localeCompare` with `{ numeric: true,
sensitivity: 'base' }` — handles mixed letter/digit labels (e.g. `Round1 <
Round2 < Round10`).

- Updated dependencies [6b6613c]
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.0.1

## 4.0.0

### Major Changes

- d74e7e0: Support peptides

### Patch Changes

- Updated dependencies [d74e7e0]
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.0.0

## 3.2.6

### Patch Changes

- a64dda5: Fix settings inconsistency when upstream selections change:
  - "Export specific comparisons" and "Present in rounds" now clear entries that no longer match the current condition order.
  - Target antigen, negative controls, and sequenced library antigen are cleared when the antigen column changes.
  - Switching condition or antigen columns no longer leaves the condition/control order empty (caused by the sync watchers acting on stale `useWatchFetch` data during the column transition).

## 3.2.5

### Patch Changes

- Updated dependencies [9ea6985]
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.2.4

## 3.2.4

### Patch Changes

- Updated dependencies [8a37399]
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.2.3

## 3.2.3

### Patch Changes

- 1529eae: update graph-maker version

## 3.2.2

### Patch Changes

- 870d494: Update default values
- Updated dependencies [870d494]
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.2.2

## 3.2.1

### Patch Changes

- bf55aca: Modify default pseudocount
- Updated dependencies [bf55aca]
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.2.1

## 3.2.0

### Minor Changes

- 8956099: Library selection by metadata and bug fixes

### Patch Changes

- Updated dependencies [8956099]
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.2.0

## 3.1.2

### Patch Changes

- 0605e4d: Fix logic showing negative control related options
- Updated dependencies [0605e4d]
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.1.2

## 3.1.1

### Patch Changes

- 16510b7: Adjust enrichment threshold
- Updated dependencies [16510b7]
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.1.1

## 3.1.0

### Minor Changes

- b1ff4a5: Include library usage and enrichment based on a single negative control

### Patch Changes

- ca0ae15: Rename variable and improve conditions check
- 9e22a47: Filter out non-antigen-specific conditions from options
- Updated dependencies [ca0ae15]
- Updated dependencies [9e22a47]
- Updated dependencies [b1ff4a5]
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.1.0

## 3.0.1

### Patch Changes

- effba88: update dependencies

## 3.0.0

### Major Changes

- d76b735: Upgrade to include specific antigen selection, negative control usage, improved filters and pseudocount usage

### Patch Changes

- Updated dependencies [d76b735]
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.0.0

## 2.13.6

### Patch Changes

- 089279c: Labels migration

## 2.13.5

### Patch Changes

- efe36e8: Fix unnecessary table rerenders

## 2.13.4

### Patch Changes

- 70243e2: Support custom block title
- Updated dependencies [70243e2]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.11.5

## 2.13.3

### Patch Changes

- 69998c8: Show running state for tables and graphs, migrate to new project template
- Updated dependencies [69998c8]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.11.4

## 2.13.2

### Patch Changes

- Updated dependencies [7b64916]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.11.3

## 2.13.1

### Patch Changes

- 03dd5a5: update graph-maker version

## 2.13.0

### Minor Changes

- 08c2cea: Fix MILAB-4422 bug

### Patch Changes

- 344bdb7: Reset conditionOrder after changing conditionColumnRef

## 2.12.1

### Patch Changes

- b7af80a: technical release
- c3cf16a: technical release
- 087861a: technical release
- df1d277: technical release
- e57c186: technical release
- Updated dependencies [b7af80a]
- Updated dependencies [c3cf16a]
- Updated dependencies [087861a]
- Updated dependencies [df1d277]
- Updated dependencies [e57c186]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.11.2

## 2.12.0

### Minor Changes

- 30383bc: Support empty inputs

## 2.11.1

### Patch Changes

- 42f20a5: Switch from line plot to scatter plot
- Updated dependencies [42f20a5]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.11.1

## 2.11.0

### Minor Changes

- 3548d8a: Export additional enrichment scores

### Patch Changes

- 090d6c8: Allow selection of specific enrichment comparisons to export
- Updated dependencies [090d6c8]
- Updated dependencies [3548d8a]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.11.0

## 2.10.3

### Patch Changes

- b15e3d9: technical release
- Updated dependencies [b15e3d9]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.10.3

## 2.10.2

### Patch Changes

- Updated dependencies [293fcf5]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.10.2

## 2.10.1

### Patch Changes

- Updated dependencies [2aa0f2a]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.10.1

## 2.10.0

### Minor Changes

- 78ab568: Custom clonotype definition for enrichment analysis

### Patch Changes

- Updated dependencies [78ab568]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.10.0

## 2.9.2

### Patch Changes

- 89ff894: update graph-maker version

## 2.9.1

### Patch Changes

- 859d9d1: Updated SDK.
- Updated dependencies [859d9d1]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.9.1

## 2.9.0

### Minor Changes

- 4270125: Stats work with an empty table (all filtered)

### Patch Changes

- Updated dependencies [4270125]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.9.0

## 2.8.0

### Minor Changes

- eaffd65: Added clonotype filtering option.

### Patch Changes

- Updated dependencies [eaffd65]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.8.0

## 2.7.0

### Minor Changes

- bc547f7: Show block defined cutoff in UI
- 076d9c6: Add stats window

### Patch Changes

- Updated dependencies [bc547f7]
- Updated dependencies [076d9c6]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.7.0

## 2.6.1

### Patch Changes

- 9d43ceb: fix graph-maker version

## 2.6.0

### Minor Changes

- 5fed921: Switch to polars

## 2.5.0

### Minor Changes

- adbe364: Switch to polars

## 2.4.2

### Patch Changes

- a0a4e02: Migrate to use new PlAgDataTableV2
- Updated dependencies [a0a4e02]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.6.1

## 2.4.1

### Patch Changes

- Updated dependencies [9f96153]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.6.0

## 2.4.0

### Minor Changes

- 3e10431: Add downsampling

### Patch Changes

- Updated dependencies [3e10431]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.5.0

## 2.3.1

### Patch Changes

- 0296ae9: Update exports
- Updated dependencies [0296ae9]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.4.1

## 2.3.0

### Minor Changes

- be02daf: Added overall enrichment calculation

### Patch Changes

- Updated dependencies [be02daf]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.4.0

## 2.2.0

### Minor Changes

- 23c6345: FixExports
- 83e1670: Make it work with clonotype-clusters

### Patch Changes

- Updated dependencies [23c6345]
- Updated dependencies [83e1670]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.3.0

## 2.1.0

### Minor Changes

- 919ae72: Updated clonotype labels

### Patch Changes

- Updated dependencies [919ae72]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.2.0

## 2.0.6

### Patch Changes

- Updated dependencies [a6123ff]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.1.3

## 2.0.5

### Patch Changes

- 011007d: Ordered categorical axis values
- Updated dependencies [011007d]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.1.2

## 2.0.4

### Patch Changes

- 0914a49: Updated export specifications

## 2.0.3

### Patch Changes

- 289344b: Updated line plot to show clonotype frequency
- Updated dependencies [289344b]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.1.1

## 2.0.2

### Patch Changes

- Updated dependencies [8a8b908]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.1.0

## 2.0.1

### Patch Changes

- aa5e76e: Updated block metadata
- Updated dependencies [aa5e76e]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.0.1

## 2.0.0

### Major Changes

- 32a9a57: First release

### Patch Changes

- Updated dependencies [32a9a57]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.0.0
