# @platforma-open/milaboratories.clonotype-enrichment.model

## 5.1.0

### Minor Changes

- f61905b: The block declares `applyParams`, so its params can be written onto an existing block as well as onto a new one. Table and graph states are kept; the subtitle label and the design plan are kept only while the settings they were derived from stay the same.

### Patch Changes

- f4648f1: Update the block SDK to 1.97.

## 5.0.6

## 5.0.5

### Patch Changes

- fce9d8b: Compute every design end point as classic mode computes its target: the arm and its library as the track, filters on the end point's own path, controls as negative antigens, and classic's stats and plot rules; drop the fraction preference comparisons and the automatic sort-fraction controls
- e544394: Carry the experiment design and its settings through project templates; the plan is built again in the new project
- b471bd6: Facet the enrichment bubble, frequency line and frequency bar plots instead of tabbing them, with each facet keeping its own axes
- e3f7aea: Update @milaboratories/graph-maker to 1.11.2
- Updated dependencies [e544394]
  - @platforma-open/milaboratories.clonotype-enrichment.kind@2.4.0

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
  - @platforma-open/milaboratories.clonotype-enrichment.kind@2.3.0

## 5.0.3

### Patch Changes

- 455c858: Keep the per-clonotype abundance of a cluster input in project templates

  The initialization params of the kind carry `clonotypeAbundanceRef`, the per-clonotype (or
  per-variant) abundance a cluster abundance was built from, and template export writes it. A
  block created from a template now runs with it, so the clonotype Max Frequency score is
  computed, and opening the block afterwards no longer changes its arguments, which made the
  block and every block below it stale. Templates without the field keep loading.

- Updated dependencies [455c858]
  - @platforma-open/milaboratories.clonotype-enrichment.kind@2.2.0

## 5.0.2

### Patch Changes

- b76a50b: Fix stale missing parent warning for DMS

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
  - @platforma-open/milaboratories.clonotype-enrichment.kind@2.1.0

## 5.0.0

### Major Changes

- 2a47627: Columns are stored by their result-pool column ids: the abundance and its subset, the condition and antigen columns, the clonotype-definition columns and, in cluster mode, the per-clonotype abundance. The picked conditions, rounds, control conditions and antigens are stored as column value references of the condition and antigen columns, so the block that produced the metadata knows which of its values this block uses. The model finds columns and builds the options of every column picker through the column collection API instead of the deprecated result pool API, and the workflow takes every column through a column bundle. The condition and antigen value pickers read the values of the picked columns in the UI, through a frame of each column, so a metadata column stored in any format can be picked from.
  Opening a project created before this change keeps its abundance and subset, and clears its condition and antigen columns and the values picked in them — conditions, rounds, target, negative controls, control conditions and library — since they were stored by ids anchored to the abundance column and as plain values, which name no producing block; they have to be picked again before the block runs. Clonotype-definition columns, stored by anchored ids too, are cleared as well: until they are picked again, each clonotype of the input is its own clonotype, as when none were picked. The initialization params of the kind carry the same ids and references, so templates made for an earlier version of the kind cannot be applied.
  A block whose configuration is incomplete still derives its args, and its run is blocked with the reasons listed (abundance, condition column, conditions, enrichment threshold, antigen column, target, control setup, library antigen); a desktop app that does not support such run checks refuses to open the block.
  Conditions, control conditions, antigens and exported comparisons that are no longer available stay selected and are marked as not available instead of being removed silently, with a tooltip naming the block that was to provide them, as a link to it, and what went wrong, and comparisons the current condition order does not produce are left out of the run.

### Patch Changes

- Updated dependencies [2a47627]
  - @platforma-open/milaboratories.clonotype-enrichment.kind@2.0.0

## 4.4.0

### Minor Changes

- 17a94b1: Parent-normalized enrichment and measurement error for designed libraries. When the dataset carries a mutation count and a parent link, every enrichment also gets a value relative to the variant's own parent. When a nucleotide dataset links to its proteins, the block pools reads to the protein level and reports an error for each value, from read counts and from the scatter of synonymous variants.

## 4.3.0

### Minor Changes

- 4675981: Update the SDK and accept a subset filter (e.g. a Repertoire Labeling label or Lead Selection picks) with the input abundance. The dataset list is built with buildDatasetOptions (requireEnrichments: false). The subset restricts the input before the analysis, so frequencies and enrichment are computed within the subset and differ from a full-data run. Outputs of a subset run carry pl7.app/inputSubset in their domain and a trace rooted in the subset, so their labels name it. Unfiltered runs are unchanged.

### Patch Changes

- Updated dependencies [4675981]
  - @platforma-open/milaboratories.clonotype-enrichment.kind@1.2.0

## 4.2.2

### Patch Changes

- c1fdf8e: Fix missing frequency and pairwise enrichment columns in the main table: give each column a condition / comparison domain so the table does not collapse them as duplicates

## 4.2.1

### Patch Changes

- d4d80f0: Fix the main table erroring out when the abundance input is switched — clustered abundance to per-clonotype abundance, say — before the block is re-run.

  The table joins the enrichment results with sequence columns discovered from the result pool. The results are keyed on the element axis of the input the last run used, but discovery was anchored on `data` — the _currently selected_ input. `outputs` survive an input change, so between the change and the next Run those two disagree, and discovery returns columns that co-index with the new input alone (a cluster centroid sequence reached through a clonotype→cluster linker, for instance). A discovered column's own `axesSpec` still names the old axis, so the per-column axis filter let it through, and the table was asked to join disjoint axes sets: `some of axes sets are disjoint`.

  Discovery is now anchored on `activeArgs` — the input the displayed results were actually computed from — so the anchor and the results always come from the same run. The sequence columns reappear once the block is re-run on the new input.

## 4.2.0

### Minor Changes

- fba70c5: Add the mandatory block kind and upgrade the SDK

  The block now declares a `kind/` package carrying its identity and its
  init-params contract — the fields a project template supplies to seed a new
  instance. The model consumes them in `init` and projects the same set back out
  via `templateParams`, so export and apply are inverses. The analysis
  configuration shapes (`DownsamplingParameters`, `FilteringConfig`,
  `AntigenControlConfig`) move to the kind and are re-exported from the model, so
  the contract has one definition. Table state, the five graph states, the
  dismissed-alert key and the auto-discovered `clonotypeAbundanceRef` stay out of
  the contract: they are view state or derived from outputs, not user
  configuration a template reproduces.

  The SDK upgrade that comes with it replaces the removed `ColumnLazy` with
  `DataColumn` at the two table call sites, and pins the `@milaboratories/helpers`
  catalog entry to the version `@platforma-sdk/model` depends on so the model's
  exported type stays nameable.

### Patch Changes

- Updated dependencies [fba70c5]
  - @platforma-open/milaboratories.clonotype-enrichment.kind@1.1.0

## 4.1.3

### Patch Changes

- f7d8d43: Switch the Control Scatter page to the `scatterplot-umap` chart type and migrate the saved chart state to it (data model `v2`).

  The page's `chartType` changed from `scatterplot` to `scatterplot-umap`. GraphMaker discards a persisted `optionsState` whose `type` doesn't match the `chartType` prop, but keeps `usedDefaultOptions` — which then reads as "the user cleared these inputs on purpose" and permanently suppresses re-applying the defaults, so the page came up with no grouping, size or tooltip content and no way to recover from the UI.

  The migration retags `optionsState.type` and drops the `shape` input, which `scatterplot-umap` does not have. Everything else — the selected sources, filters, layer settings, palettes, title and zoom — is preserved, and `usedDefaultOptions` stays valid because the page's default options did not change with the chart type. The block is named explicitly so it gets a version bump and releases.

## 4.1.2

### Patch Changes

- 7b129c4: SDK Update

## 4.1.1

### Patch Changes

- bbd32b9: Adapt block to DMS datasets, SDK update

## 4.1.0

### Minor Changes

- bb094bd: Add per-clonotype Max Frequency export for cluster input. When the input is cluster abundance, the block identifies the upstream per-clonotype primary abundance (matched by the clonotype identity the cluster's `clusterId` axis carries) and computes each clonotype's maximum frequency across target rounds (library round and negative controls excluded), using the same downsampling and frequency definition as the cluster-level frequencies. Exported on the clonotype-key axis as a `pl7.app/maxFrequency` score for ranking in Lead Selection. No column is produced for clonotype/peptide input.

## 4.0.4

### Patch Changes

- 91a001a: Migrate block onto the structurer (block-tools 2.11.1) — full SDK upgrade through workflow-tengo 6, tengo-builder 4, model/ui-vue 1.79.15. Tooling/layout only; no behavior change.

## 4.0.3

### Patch Changes

- ede4434: update dependencies
- 5b9c1c3: New Changeset

## 4.0.2

### Patch Changes

- c7e0c1f: migrate to block model v3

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

## 4.0.0

### Major Changes

- d74e7e0: Support peptides

## 3.2.4

### Patch Changes

- 9ea6985: Add other VDJ region sequence columns (CDR1, CDR2, FR1, etc.) to the enrichment table as optional columns

## 3.2.3

### Patch Changes

- 8a37399: Add clone sequence column

## 3.2.2

### Patch Changes

- 870d494: Update default values

## 3.2.1

### Patch Changes

- bf55aca: Modify default pseudocount

## 3.2.0

### Minor Changes

- 8956099: Library selection by metadata and bug fixes

## 3.1.2

### Patch Changes

- 0605e4d: Fix logic showing negative control related options

## 3.1.1

### Patch Changes

- 16510b7: Adjust enrichment threshold

## 3.1.0

### Minor Changes

- b1ff4a5: Include library usage and enrichment based on a single negative control

### Patch Changes

- ca0ae15: Rename variable and improve conditions check
- 9e22a47: Filter out non-antigen-specific conditions from options

## 3.0.0

### Major Changes

- d76b735: Upgrade to include specific antigen selection, negative control usage, improved filters and pseudocount usage

## 2.11.5

### Patch Changes

- 70243e2: Support custom block title

## 2.11.4

### Patch Changes

- 69998c8: Show running state for tables and graphs, migrate to new project template

## 2.11.3

### Patch Changes

- 7b64916: Use "Shared Clonotypes" for clonotype filtering by default

## 2.11.2

### Patch Changes

- b7af80a: technical release
- c3cf16a: technical release
- 087861a: technical release
- df1d277: technical release
- e57c186: technical release

## 2.11.1

### Patch Changes

- 42f20a5: Switch from line plot to scatter plot

## 2.11.0

### Minor Changes

- 3548d8a: Export additional enrichment scores

### Patch Changes

- 090d6c8: Allow selection of specific enrichment comparisons to export

## 2.10.3

### Patch Changes

- b15e3d9: technical release

## 2.10.2

### Patch Changes

- 293fcf5: Update python

## 2.10.1

### Patch Changes

- 2aa0f2a: Full SDK update

## 2.10.0

### Minor Changes

- 78ab568: Custom clonotype definition for enrichment analysis

## 2.9.1

### Patch Changes

- 859d9d1: Updated SDK.

## 2.9.0

### Minor Changes

- 4270125: Stats work with an empty table (all filtered)

## 2.8.0

### Minor Changes

- eaffd65: Added clonotype filtering option.

## 2.7.0

### Minor Changes

- bc547f7: Show block defined cutoff in UI
- 076d9c6: Add stats window

## 2.6.1

### Patch Changes

- a0a4e02: Migrate to use new PlAgDataTableV2

## 2.6.0

### Minor Changes

- 9f96153: title bath and fix

## 2.5.0

### Minor Changes

- 3e10431: Add downsampling

## 2.4.1

### Patch Changes

- 0296ae9: Update exports

## 2.4.0

### Minor Changes

- be02daf: Added overall enrichment calculation

## 2.3.0

### Minor Changes

- 23c6345: FixExports
- 83e1670: Make it work with clonotype-clusters

## 2.2.0

### Minor Changes

- 919ae72: Updated clonotype labels

## 2.1.3

### Patch Changes

- a6123ff: Switched clonotype labels to CDR3 sequences

## 2.1.2

### Patch Changes

- 011007d: Ordered categorical axis values

## 2.1.1

### Patch Changes

- 289344b: Updated line plot to show clonotype frequency

## 2.1.0

### Minor Changes

- 8a8b908: Make it work with single-cell

## 2.0.1

### Patch Changes

- aa5e76e: Updated block metadata

## 2.0.0

### Major Changes

- 32a9a57: First release
