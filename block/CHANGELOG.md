# @platforma-open/milaboratories.clonotype-enrichment

## 5.1.0

### Patch Changes

- f61905b: The block declares `applyParams`, so its params can be written onto an existing block as well as onto a new one. Table and graph states are kept; the subtitle label and the design plan are kept only while the settings they were derived from stay the same.
- f4648f1: Update the block SDK to 1.97.

## 5.0.6

### Patch Changes

- 3f62d82: Update workflow SDK

## 5.0.5

### Patch Changes

- fce9d8b: Compute every design end point as classic mode computes its target: the arm and its library as the track, filters on the end point's own path, controls as negative antigens, and classic's stats and plot rules; drop the fraction preference comparisons and the automatic sort-fraction controls
- b471bd6: Facet the enrichment bubble, frequency line and frequency bar plots instead of tabbing them, with each facet keeping its own axes
- e3f7aea: Update @milaboratories/graph-maker to 1.11.2

## 5.0.4

### Patch Changes

- 4dc68e5: Drop the unused negative-control flags from the block data

  `antigenControlConfig.hasSingleConditionNegativeControl` and
  `hasMultiConditionNegativeControl` only mirrored the picked control conditions and nothing read
  them, but they were part of the args. Opening a block created from a template could rewrite them,
  which made an already calculated block and every block below it stale without changing any
  result. They are no longer stored, sent to the workflow or exported to templates; the kind no
  longer requires them and drops them from templates that still carry them.

## 5.0.3

### Patch Changes

- 455c858: Keep the per-clonotype abundance of a cluster input in project templates

  The initialization params of the kind carry `clonotypeAbundanceRef`, the per-clonotype (or
  per-variant) abundance a cluster abundance was built from, and template export writes it. A
  block created from a template now runs with it, so the clonotype Max Frequency score is
  computed, and opening the block afterwards no longer changes its arguments, which made the
  block and every block below it stale. Templates without the field keep loading.

## 5.0.2

### Patch Changes

- b76a50b: Fix stale missing parent warning for DMS

## 5.0.1

## 5.0.0

### Major Changes

- 2a47627: Columns are stored by their result-pool column ids: the abundance and its subset, the condition and antigen columns, the clonotype-definition columns and, in cluster mode, the per-clonotype abundance. The picked conditions, rounds, control conditions and antigens are stored as column value references of the condition and antigen columns, so the block that produced the metadata knows which of its values this block uses. The model finds columns and builds the options of every column picker through the column collection API instead of the deprecated result pool API, and the workflow takes every column through a column bundle. The condition and antigen value pickers read the values of the picked columns in the UI, through a frame of each column, so a metadata column stored in any format can be picked from.
  Opening a project created before this change keeps its abundance and subset, and clears its condition and antigen columns and the values picked in them — conditions, rounds, target, negative controls, control conditions and library — since they were stored by ids anchored to the abundance column and as plain values, which name no producing block; they have to be picked again before the block runs. Clonotype-definition columns, stored by anchored ids too, are cleared as well: until they are picked again, each clonotype of the input is its own clonotype, as when none were picked. The initialization params of the kind carry the same ids and references, so templates made for an earlier version of the kind cannot be applied.
  A block whose configuration is incomplete still derives its args, and its run is blocked with the reasons listed (abundance, condition column, conditions, enrichment threshold, antigen column, target, control setup, library antigen); a desktop app that does not support such run checks refuses to open the block.
  Conditions, control conditions, antigens and exported comparisons that are no longer available stay selected and are marked as not available instead of being removed silently, with a tooltip naming the block that was to provide them, as a link to it, and what went wrong, and comparisons the current condition order does not produce are left out of the run.

## 4.4.0

### Minor Changes

- 17a94b1: Parent-normalized enrichment and measurement error for designed libraries. When the dataset carries a mutation count and a parent link, every enrichment also gets a value relative to the variant's own parent. When a nucleotide dataset links to its proteins, the block pools reads to the protein level and reports an error for each value, from read counts and from the scatter of synonymous variants.

## 4.3.0

### Minor Changes

- 4675981: Update the SDK and accept a subset filter (e.g. a Repertoire Labeling label or Lead Selection picks) with the input abundance. The dataset list is built with buildDatasetOptions (requireEnrichments: false). The subset restricts the input before the analysis, so frequencies and enrichment are computed within the subset and differ from a full-data run. Outputs of a subset run carry pl7.app/inputSubset in their domain and a trace rooted in the subset, so their labels name it. Unfiltered runs are unchanged.

## 4.2.2

### Patch Changes

- c1fdf8e: Fix missing frequency and pairwise enrichment columns in the main table: give each column a condition / comparison domain so the table does not collapse them as duplicates

## 3.2.2

### Patch Changes

- 05d1812: Update SDK: PlAgDataTable no longer recreates its grid in an endless loop

## 3.2.1

### Patch Changes

- d4d80f0: Fix the main table erroring out when the abundance input is switched — clustered abundance to per-clonotype abundance, say — before the block is re-run.

  The table joins the enrichment results with sequence columns discovered from the result pool. The results are keyed on the element axis of the input the last run used, but discovery was anchored on `data` — the _currently selected_ input. `outputs` survive an input change, so between the change and the next Run those two disagree, and discovery returns columns that co-index with the new input alone (a cluster centroid sequence reached through a clonotype→cluster linker, for instance). A discovered column's own `axesSpec` still names the old axis, so the per-column axis filter let it through, and the table was asked to join disjoint axes sets: `some of axes sets are disjoint`.

  Discovery is now anchored on `activeArgs` — the input the displayed results were actually computed from — so the anchor and the results always come from the same run. The sequence columns reappear once the block is re-run on the new input.

## 3.2.0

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

## 3.1.7

### Patch Changes

- f7d8d43: Switch the Control Scatter page to the `scatterplot-umap` chart type and migrate the saved chart state to it (data model `v2`).

  The page's `chartType` changed from `scatterplot` to `scatterplot-umap`. GraphMaker discards a persisted `optionsState` whose `type` doesn't match the `chartType` prop, but keeps `usedDefaultOptions` — which then reads as "the user cleared these inputs on purpose" and permanently suppresses re-applying the defaults, so the page came up with no grouping, size or tooltip content and no way to recover from the UI.

  The migration retags `optionsState.type` and drops the `shape` input, which `scatterplot-umap` does not have. Everything else — the selected sources, filters, layer settings, palettes, title and zoom — is preserved, and `usedDefaultOptions` stays valid because the page's default options did not change with the chart type. The block is named explicitly so it gets a version bump and releases.

## 3.1.6

### Patch Changes

- 97327c8: MILAB-6626: add the `condition-order` trace step (block label) to the per-element "Max Frequency" column, mirroring the enrichment columns. Previously the column carried only a single generic trace step, so when several enrichment analyses ran over the same clonotype library their "<Element> Max Frequency" columns were labelled identically and `deriveDistinctLabels` could not tell them apart downstream (e.g. duplicate "Clonotype Max Frequency" entries in the antibody-tcr-lead-selection ranking/filter lists). With the block-label step present, each column now disambiguates per block, exactly as the Log2FC columns already do. The block is named explicitly so it gets a version bump and releases — the automatic cascade from sub-packages is no longer reliable.

## 3.1.5

### Patch Changes

- f5e4a8f: Release software

## 3.1.4

### Patch Changes

- 7b129c4: SDK Update

## 3.1.3

### Patch Changes

- eb76053: MILAB-6564: use the `bright` default palette on the Lines page. Also update graph-maker to 1.6.1 and refresh SDK dependencies via `upgrade-sdk` (includes the block structurer migration). The block is named explicitly so it gets a version bump and releases — the automatic cascade from sub-packages is no longer reliable.

## 3.1.2

### Patch Changes

- b7b2b71: Update SDK

## 3.1.1

### Patch Changes

- bbd32b9: Adapt block to DMS datasets, SDK update

## 3.1.0

### Minor Changes

- bb094bd: Add per-clonotype Max Frequency export for cluster input. When the input is cluster abundance, the block identifies the upstream per-clonotype primary abundance (matched by the clonotype identity the cluster's `clusterId` axis carries) and computes each clonotype's maximum frequency across target rounds (library round and negative controls excluded), using the same downsampling and frequency definition as the cluster-level frequencies. Exported on the clonotype-key axis as a `pl7.app/maxFrequency` score for ranking in Lead Selection. No column is produced for clonotype/peptide input.

### Patch Changes

- Updated dependencies [bb094bd]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@4.1.0
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.1.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@4.1.0

## 3.0.6

### Patch Changes

- Updated dependencies [91a001a]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@4.0.2
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.0.4
  - @platforma-open/milaboratories.clonotype-enrichment.ui@4.0.4

## 3.0.5

### Patch Changes

- 5b9c1c3: New Changeset
- Updated dependencies [ede4434]
- Updated dependencies [5b9c1c3]
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.0.3
  - @platforma-open/milaboratories.clonotype-enrichment.ui@4.0.3

## 3.0.4

### Patch Changes

- Updated dependencies [c7e0c1f]
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.0.2
  - @platforma-open/milaboratories.clonotype-enrichment.ui@4.0.2

## 3.0.3

### Patch Changes

- fb62640: Universalize block

## 3.0.2

### Patch Changes

- ade5149: Fix `additionalEnrichments` per-comparison Log2FC columns colliding in the result pool. Each per-comparison column now carries `domain["pl7.app/enrichment/type"] = "comparison"` and `domain["pl7.app/enrichment/comparison"] = <X vs Y>`, mirroring the disambiguation pattern already used for the Overall Log2FC column. Per-comparison columns are now visible to downstream blocks (Clonotype Browser, Antibody Lead Selection).
- Updated dependencies [ade5149]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@4.0.1

## 3.0.1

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
  - @platforma-open/milaboratories.clonotype-enrichment.ui@4.0.1

## 3.0.0

### Major Changes

- d74e7e0: Support peptides

### Patch Changes

- Updated dependencies [d74e7e0]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@4.0.0
  - @platforma-open/milaboratories.clonotype-enrichment.model@4.0.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@4.0.0

## 2.2.46

### Patch Changes

- a64dda5: Fix settings inconsistency when upstream selections change:
  - "Export specific comparisons" and "Present in rounds" now clear entries that no longer match the current condition order.
  - Target antigen, negative controls, and sequenced library antigen are cleared when the antigen column changes.
  - Switching condition or antigen columns no longer leaves the condition/control order empty (caused by the sync watchers acting on stale `useWatchFetch` data during the column transition).
- Updated dependencies [a64dda5]
  - @platforma-open/milaboratories.clonotype-enrichment.ui@3.2.6

## 2.2.45

### Patch Changes

- 9ea6985: Add other VDJ region sequence columns (CDR1, CDR2, FR1, etc.) to the enrichment table as optional columns
- Updated dependencies [9ea6985]
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.2.4
  - @platforma-open/milaboratories.clonotype-enrichment.ui@3.2.5

## 2.2.44

### Patch Changes

- Updated dependencies [8a37399]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@3.2.1
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.2.3
  - @platforma-open/milaboratories.clonotype-enrichment.ui@3.2.4

## 2.2.43

### Patch Changes

- Updated dependencies [1529eae]
  - @platforma-open/milaboratories.clonotype-enrichment.ui@3.2.3

## 2.2.42

### Patch Changes

- 2925661: Downgrade @milaboratories/graph-maker to 1.1.224

## 2.2.41

### Patch Changes

- Updated dependencies [870d494]
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.2.2
  - @platforma-open/milaboratories.clonotype-enrichment.ui@3.2.2

## 2.2.40

### Patch Changes

- Updated dependencies [bf55aca]
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.2.1
  - @platforma-open/milaboratories.clonotype-enrichment.ui@3.2.1

## 2.2.39

### Patch Changes

- Updated dependencies [8956099]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@3.2.0
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.2.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@3.2.0

## 2.2.38

### Patch Changes

- Updated dependencies [0605e4d]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@3.1.2
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.1.2
  - @platforma-open/milaboratories.clonotype-enrichment.ui@3.1.2

## 2.2.37

### Patch Changes

- Updated dependencies [16510b7]
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.1.1
  - @platforma-open/milaboratories.clonotype-enrichment.ui@3.1.1

## 2.2.36

### Patch Changes

- Updated dependencies [77b02ac]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@3.1.1

## 2.2.35

### Patch Changes

- Updated dependencies [ca0ae15]
- Updated dependencies [9e22a47]
- Updated dependencies [b1ff4a5]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@3.1.0
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.1.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@3.1.0

## 2.2.34

### Patch Changes

- Updated dependencies [effba88]
  - @platforma-open/milaboratories.clonotype-enrichment.ui@3.0.1

## 2.2.33

### Patch Changes

- c1e8eb9: SDK Update

## 2.2.32

### Patch Changes

- Updated dependencies [d76b735]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@3.0.0
  - @platforma-open/milaboratories.clonotype-enrichment.model@3.0.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@3.0.0

## 2.2.31

### Patch Changes

- @platforma-open/milaboratories.clonotype-enrichment.workflow@2.22.4

## 2.2.30

### Patch Changes

- Updated dependencies [089279c]
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.13.6

## 2.2.29

### Patch Changes

- efe36e8: Fix unnecessary table rerenders
- Updated dependencies [efe36e8]
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.13.5

## 2.2.28

### Patch Changes

- Updated dependencies [70243e2]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.22.3
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.11.5
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.13.4

## 2.2.27

### Patch Changes

- 69998c8: Show running state for tables and graphs, migrate to new project template
- Updated dependencies [69998c8]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.22.2
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.11.4
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.13.3

## 2.2.26

### Patch Changes

- Updated dependencies [7b64916]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.11.3
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.13.2

## 2.2.25

### Patch Changes

- f34a79b: Block metadata updated

## 2.2.24

### Patch Changes

- cfc2a24: Update SDK

## 2.2.23

### Patch Changes

- Updated dependencies [03dd5a5]
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.13.1

## 2.2.22

### Patch Changes

- Updated dependencies [4602121]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.22.1

## 2.2.21

### Patch Changes

- Updated dependencies [344bdb7]
- Updated dependencies [08c2cea]
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.13.0
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.22.0

## 2.2.20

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
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.12.1
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.21.1

## 2.2.19

### Patch Changes

- Updated dependencies [30383bc]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.21.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.12.0

## 2.2.18

### Patch Changes

- Updated dependencies [42f20a5]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.11.1
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.11.1

## 2.2.17

### Patch Changes

- Updated dependencies [090d6c8]
- Updated dependencies [3548d8a]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.20.0
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.11.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.11.0

## 2.2.16

### Patch Changes

- b15e3d9: technical release
- Updated dependencies [b15e3d9]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.10.3
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.10.3
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.19.3

## 2.2.15

### Patch Changes

- Updated dependencies [293fcf5]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.10.2
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.19.2
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.10.2

## 2.2.14

### Patch Changes

- Updated dependencies [2aa0f2a]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.10.1
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.19.1
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.10.1

## 2.2.13

### Patch Changes

- Updated dependencies [78ab568]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.19.0
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.10.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.10.0

## 2.2.12

### Patch Changes

- Updated dependencies [89ff894]
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.9.2

## 2.2.11

### Patch Changes

- 859d9d1: Updated SDK.
- Updated dependencies [859d9d1]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.9.1
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.9.1
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.18.2

## 2.2.10

### Patch Changes

- Updated dependencies [4270125]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.9.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.9.0
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.18.1

## 2.2.9

### Patch Changes

- Updated dependencies [eaffd65]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.18.0
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.8.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.8.0

## 2.2.8

### Patch Changes

- @platforma-open/milaboratories.clonotype-enrichment.workflow@2.17.1

## 2.2.7

### Patch Changes

- Updated dependencies [bc547f7]
- Updated dependencies [076d9c6]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.17.0
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.7.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.7.0

## 2.2.6

### Patch Changes

- Updated dependencies [9d43ceb]
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.6.1

## 2.2.5

### Patch Changes

- Updated dependencies [40fd37c]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.16.0

## 2.2.4

### Patch Changes

- @platforma-open/milaboratories.clonotype-enrichment.workflow@2.15.1

## 2.2.3

### Patch Changes

- Updated dependencies [5fed921]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.15.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.6.0

## 2.2.2

### Patch Changes

- Updated dependencies [adbe364]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.14.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.5.0

## 2.2.1

### Patch Changes

- 5ba1d70: allow prepare venv on Windows

## 2.2.0

### Minor Changes

- a531978: allow prepare venv on Windows

## 2.1.17

### Patch Changes

- Updated dependencies [a0a4e02]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.6.1
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.4.2

## 2.1.16

### Patch Changes

- Updated dependencies [43d0b54]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.13.2

## 2.1.15

### Patch Changes

- Updated dependencies [550da5a]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.13.1

## 2.1.14

### Patch Changes

- Updated dependencies [ba39f6b]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.13.0

## 2.1.13

### Patch Changes

- Updated dependencies [9f96153]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.12.0
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.6.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.4.1

## 2.1.12

### Patch Changes

- Updated dependencies [3e10431]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.11.0
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.5.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.4.0

## 2.1.11

### Patch Changes

- d86e8a9: chore fix version

## 2.1.10

### Patch Changes

- cdc9968: chore: revert for MSA

## 2.1.9

### Patch Changes

- Updated dependencies [b1f7a29]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.10.0

## 2.1.8

### Patch Changes

- Updated dependencies [0cfdc3f]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.9.0

## 2.1.7

### Patch Changes

- @platforma-open/milaboratories.clonotype-enrichment.workflow@2.8.2

## 2.1.6

### Patch Changes

- Updated dependencies [0296ae9]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.8.1
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.4.1
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.3.1

## 2.1.5

### Patch Changes

- Updated dependencies [6aa03bc]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.8.0

## 2.1.4

### Patch Changes

- Updated dependencies [be02daf]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.7.0
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.4.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.3.0

## 2.1.3

### Patch Changes

- Updated dependencies [2e7dbd6]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.6.0

## 2.1.2

### Patch Changes

- Updated dependencies [23c6345]
- Updated dependencies [83e1670]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.5.0
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.3.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.2.0

## 2.1.1

### Patch Changes

- Updated dependencies [75a9217]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.4.0

## 2.1.0

### Minor Changes

- d25d397: Update SDK

## 2.0.9

### Patch Changes

- Updated dependencies [919ae72]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.3.0
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.2.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.1.0

## 2.0.8

### Patch Changes

- Updated dependencies [a6123ff]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.2.4
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.1.3
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.0.6

## 2.0.7

### Patch Changes

- 011007d: Ordered categorical axis values
- Updated dependencies [011007d]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.1.2
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.0.5
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.2.3

## 2.0.6

### Patch Changes

- Updated dependencies [0914a49]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.2.2
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.0.4

## 2.0.5

### Patch Changes

- Updated dependencies [289344b]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.2.1
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.1.1
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.0.3

## 2.0.4

### Patch Changes

- Updated dependencies [70095f8]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.2.0

## 2.0.3

### Patch Changes

- Updated dependencies [8a8b908]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.1.0
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.1.1
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.0.2

## 2.0.2

### Patch Changes

- Updated dependencies [d9ba31f]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.1.0

## 2.0.1

### Patch Changes

- aa5e76e: Updated block metadata
- Updated dependencies [aa5e76e]
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.0.1
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.0.1
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.0.1

## 2.0.0

### Major Changes

- 32a9a57: First release

### Patch Changes

- Updated dependencies [32a9a57]
  - @platforma-open/milaboratories.clonotype-enrichment.model@2.0.0
  - @platforma-open/milaboratories.clonotype-enrichment.ui@2.0.0
  - @platforma-open/milaboratories.clonotype-enrichment.workflow@2.0.0
