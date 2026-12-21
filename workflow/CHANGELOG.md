# @platforma-open/milaboratories.clonotype-enrichment.workflow

## 5.1.0

## 5.0.6

### Patch Changes

- 3f62d82: Update workflow SDK

## 5.0.5

### Patch Changes

- fce9d8b: Compute every design end point as classic mode computes its target: the arm and its library as the track, filters on the end point's own path, controls as negative antigens, and classic's stats and plot rules; drop the fraction preference comparisons and the automatic sort-fraction controls
- Updated dependencies [fce9d8b]
  - @platforma-open/milaboratories.clonotype-enrichment.software@3.4.1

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

## 5.0.0

### Major Changes

- 2a47627: Columns are stored by their result-pool column ids: the abundance and its subset, the condition and antigen columns, the clonotype-definition columns and, in cluster mode, the per-clonotype abundance. The picked conditions, rounds, control conditions and antigens are stored as column value references of the condition and antigen columns, so the block that produced the metadata knows which of its values this block uses. The model finds columns and builds the options of every column picker through the column collection API instead of the deprecated result pool API, and the workflow takes every column through a column bundle. The condition and antigen value pickers read the values of the picked columns in the UI, through a frame of each column, so a metadata column stored in any format can be picked from.
  Opening a project created before this change keeps its abundance and subset, and clears its condition and antigen columns and the values picked in them — conditions, rounds, target, negative controls, control conditions and library — since they were stored by ids anchored to the abundance column and as plain values, which name no producing block; they have to be picked again before the block runs. Clonotype-definition columns, stored by anchored ids too, are cleared as well: until they are picked again, each clonotype of the input is its own clonotype, as when none were picked. The initialization params of the kind carry the same ids and references, so templates made for an earlier version of the kind cannot be applied.
  A block whose configuration is incomplete still derives its args, and its run is blocked with the reasons listed (abundance, condition column, conditions, enrichment threshold, antigen column, target, control setup, library antigen); a desktop app that does not support such run checks refuses to open the block.
  Conditions, control conditions, antigens and exported comparisons that are no longer available stay selected and are marked as not available instead of being removed silently, with a tooltip naming the block that was to provide them, as a link to it, and what went wrong, and comparisons the current condition order does not produce are left out of the run.

## 4.4.0

### Minor Changes

- 17a94b1: Parent-normalized enrichment and measurement error for designed libraries. When the dataset carries a mutation count and a parent link, every enrichment also gets a value relative to the variant's own parent. When a nucleotide dataset links to its proteins, the block pools reads to the protein level and reports an error for each value, from read counts and from the scatter of synonymous variants.

### Patch Changes

- Updated dependencies [17a94b1]
  - @platforma-open/milaboratories.clonotype-enrichment.software@3.4.0

## 4.3.0

### Minor Changes

- 4675981: Update the SDK and accept a subset filter (e.g. a Repertoire Labeling label or Lead Selection picks) with the input abundance. The dataset list is built with buildDatasetOptions (requireEnrichments: false). The subset restricts the input before the analysis, so frequencies and enrichment are computed within the subset and differ from a full-data run. Outputs of a subset run carry pl7.app/inputSubset in their domain and a trace rooted in the subset, so their labels name it. Unfiltered runs are unchanged.

## 4.2.2

### Patch Changes

- c1fdf8e: Fix missing frequency and pairwise enrichment columns in the main table: give each column a condition / comparison domain so the table does not collapse them as duplicates

## 4.1.5

### Patch Changes

- 97327c8: MILAB-6626: add the `condition-order` trace step (block label) to the per-element "Max Frequency" column, mirroring the enrichment columns. Previously the column carried only a single generic trace step, so when several enrichment analyses ran over the same clonotype library their "<Element> Max Frequency" columns were labelled identically and `deriveDistinctLabels` could not tell them apart downstream (e.g. duplicate "Clonotype Max Frequency" entries in the antibody-tcr-lead-selection ranking/filter lists). With the block-label step present, each column now disambiguates per block, exactly as the Log2FC columns already do. The block is named explicitly so it gets a version bump and releases — the automatic cascade from sub-packages is no longer reliable.

## 4.1.4

### Patch Changes

- f5e4a8f: Release software
- Updated dependencies [f5e4a8f]
  - @platforma-open/milaboratories.clonotype-enrichment.software@3.3.2

## 4.1.3

### Patch Changes

- 7b129c4: SDK Update

## 4.1.2

### Patch Changes

- Updated dependencies [eb76053]
  - @platforma-open/milaboratories.clonotype-enrichment.software@3.3.1

## 4.1.1

### Patch Changes

- bbd32b9: Adapt block to DMS datasets, SDK update

## 4.1.0

### Minor Changes

- bb094bd: Add per-clonotype Max Frequency export for cluster input. When the input is cluster abundance, the block identifies the upstream per-clonotype primary abundance (matched by the clonotype identity the cluster's `clusterId` axis carries) and computes each clonotype's maximum frequency across target rounds (library round and negative controls excluded), using the same downsampling and frequency definition as the cluster-level frequencies. Exported on the clonotype-key axis as a `pl7.app/maxFrequency` score for ranking in Lead Selection. No column is produced for clonotype/peptide input.

### Patch Changes

- Updated dependencies [bb094bd]
  - @platforma-open/milaboratories.clonotype-enrichment.software@3.3.0

## 4.0.2

### Patch Changes

- 91a001a: Migrate block onto the structurer (block-tools 2.11.1) — full SDK upgrade through workflow-tengo 6, tengo-builder 4, model/ui-vue 1.79.15. Tooling/layout only; no behavior change.
- Updated dependencies [91a001a]
  - @platforma-open/milaboratories.clonotype-enrichment.software@3.2.1

## 4.0.1

### Patch Changes

- ade5149: Fix `additionalEnrichments` per-comparison Log2FC columns colliding in the result pool. Each per-comparison column now carries `domain["pl7.app/enrichment/type"] = "comparison"` and `domain["pl7.app/enrichment/comparison"] = <X vs Y>`, mirroring the disambiguation pattern already used for the Overall Log2FC column. Per-comparison columns are now visible to downstream blocks (Clonotype Browser, Antibody Lead Selection).

## 4.0.0

### Major Changes

- d74e7e0: Support peptides

## 3.2.1

### Patch Changes

- 8a37399: Add clone sequence column

## 3.2.0

### Minor Changes

- 8956099: Library selection by metadata and bug fixes

### Patch Changes

- Updated dependencies [8956099]
  - @platforma-open/milaboratories.clonotype-enrichment.software@3.2.0

## 3.1.2

### Patch Changes

- 0605e4d: Fix logic showing negative control related options

## 3.1.1

### Patch Changes

- 77b02ac: rename control columns

## 3.1.0

### Minor Changes

- b1ff4a5: Include library usage and enrichment based on a single negative control

### Patch Changes

- ca0ae15: Rename variable and improve conditions check
- Updated dependencies [ca0ae15]
- Updated dependencies [b1ff4a5]
  - @platforma-open/milaboratories.clonotype-enrichment.software@3.1.0

## 3.0.0

### Major Changes

- d76b735: Upgrade to include specific antigen selection, negative control usage, improved filters and pseudocount usage

### Patch Changes

- Updated dependencies [d76b735]
  - @platforma-open/milaboratories.clonotype-enrichment.software@3.0.0

## 2.22.4

### Patch Changes

- Updated dependencies [f02f9f7]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.17.3

## 2.22.3

### Patch Changes

- 70243e2: Support custom block title

## 2.22.2

### Patch Changes

- 69998c8: Show running state for tables and graphs, migrate to new project template
- Updated dependencies [69998c8]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.17.2

## 2.22.1

### Patch Changes

- 4602121: Support parquet format (update SDK)

## 2.22.0

### Minor Changes

- 08c2cea: Fix MILAB-4422 bug

## 2.21.1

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
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.17.1

## 2.21.0

### Minor Changes

- 30383bc: Support empty inputs

### Patch Changes

- Updated dependencies [30383bc]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.17.0

## 2.20.0

### Minor Changes

- 3548d8a: Export additional enrichment scores

### Patch Changes

- 090d6c8: Allow selection of specific enrichment comparisons to export
- Updated dependencies [3548d8a]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.16.0

## 2.19.3

### Patch Changes

- b15e3d9: technical release
- Updated dependencies [b15e3d9]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.15.3

## 2.19.2

### Patch Changes

- Updated dependencies [293fcf5]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.15.2

## 2.19.1

### Patch Changes

- Updated dependencies [2aa0f2a]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.15.1

## 2.19.0

### Minor Changes

- 78ab568: Custom clonotype definition for enrichment analysis

### Patch Changes

- Updated dependencies [78ab568]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.15.0

## 2.18.2

### Patch Changes

- 859d9d1: Updated SDK.
- Updated dependencies [859d9d1]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.14.1

## 2.18.1

### Patch Changes

- Updated dependencies [4270125]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.14.0

## 2.18.0

### Minor Changes

- eaffd65: Added clonotype filtering option.

### Patch Changes

- Updated dependencies [eaffd65]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.13.0

## 2.17.1

### Patch Changes

- Updated dependencies [52844c2]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.12.1

## 2.17.0

### Minor Changes

- bc547f7: Show block defined cutoff in UI
- 076d9c6: Add stats window

### Patch Changes

- Updated dependencies [076d9c6]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.12.0

## 2.16.0

### Minor Changes

- 40fd37c: Update trace and domain

## 2.15.1

### Patch Changes

- Updated dependencies [56e442d]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.11.0

## 2.15.0

### Minor Changes

- 5fed921: Switch to polars

### Patch Changes

- Updated dependencies [5fed921]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.10.0

## 2.14.0

### Minor Changes

- adbe364: Switch to polars

### Patch Changes

- Updated dependencies [adbe364]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.9.0

## 2.13.2

### Patch Changes

- 43d0b54: further char fix

## 2.13.1

### Patch Changes

- 550da5a: Replace special chars for column ids

## 2.13.0

### Minor Changes

- ba39f6b: Increase allocated memory

## 2.12.0

### Minor Changes

- 9f96153: title bath and fix

### Patch Changes

- Updated dependencies [9f96153]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.8.0

## 2.11.0

### Minor Changes

- 3e10431: Add downsampling

### Patch Changes

- Updated dependencies [3e10431]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.7.0

## 2.10.0

### Minor Changes

- b1f7a29: Add annotations for number formatting, update sdk deps and migrate to csvFileBuilder() accordingly

## 2.9.0

### Minor Changes

- 0cfdc3f: chore: update deps

## 2.8.2

### Patch Changes

- Updated dependencies [6672438]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.6.0

## 2.8.1

### Patch Changes

- 0296ae9: Update exports

## 2.8.0

### Minor Changes

- 6aa03bc: Label and threshold changes

### Patch Changes

- Updated dependencies [6aa03bc]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.5.0

## 2.7.0

### Minor Changes

- be02daf: Added overall enrichment calculation

### Patch Changes

- Updated dependencies [be02daf]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.4.0

## 2.6.0

### Minor Changes

- 2e7dbd6: Fixes for single-cell

### Patch Changes

- Updated dependencies [2e7dbd6]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.3.0

## 2.5.0

### Minor Changes

- 23c6345: FixExports
- 83e1670: Make it work with clonotype-clusters

### Patch Changes

- Updated dependencies [23c6345]
- Updated dependencies [83e1670]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.2.0

## 2.4.0

### Minor Changes

- 75a9217: Clean code

## 2.3.0

### Minor Changes

- 919ae72: Updated clonotype labels

## 2.2.4

### Patch Changes

- a6123ff: Switched clonotype labels to CDR3 sequences

## 2.2.3

### Patch Changes

- 011007d: Ordered categorical axis values
- Updated dependencies [011007d]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.1.2

## 2.2.2

### Patch Changes

- 0914a49: Updated export specifications

## 2.2.1

### Patch Changes

- 289344b: Updated line plot to show clonotype frequency
- Updated dependencies [289344b]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.1.1

## 2.2.0

### Minor Changes

- 70095f8: Update specs

## 2.1.1

### Patch Changes

- Updated dependencies [8a8b908]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.1.0

## 2.1.0

### Minor Changes

- d9ba31f: Export enrichment and frequency

## 2.0.1

### Patch Changes

- aa5e76e: Updated block metadata
- Updated dependencies [aa5e76e]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.0.1

## 2.0.0

### Major Changes

- 32a9a57: First release

### Patch Changes

- Updated dependencies [32a9a57]
  - @platforma-open/milaboratories.clonotype-enrichment.software@2.0.0
