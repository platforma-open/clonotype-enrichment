---
"@platforma-open/milaboratories.clonotype-enrichment.software": patch
"@platforma-open/milaboratories.clonotype-enrichment": patch
"@platforma-open/milaboratories.clonotype-enrichment.workflow": patch
"@platforma-open/milaboratories.clonotype-enrichment.model": patch
"@platforma-open/milaboratories.clonotype-enrichment.ui": patch
"@platforma-open/milaboratories.clonotype-enrichment.kind": patch
---

- Downsampling, enrichment, frequency and parent-enrichment steps request memory from the size of their input table instead of a fixed 16-32 GiB, so small datasets start sooner and large ones get the memory they need
- Wide enrichment tables also account for the number of elements and pairwise target and control comparisons
- On queues that report out-of-memory failures, eligible steps retry up to twice with double the memory each time
- Highest-enrichment export processes comparisons in batches to reduce peak memory usage
