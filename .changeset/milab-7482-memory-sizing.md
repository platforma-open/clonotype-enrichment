---
"@platforma-open/milaboratories.clonotype-enrichment": patch
"@platforma-open/milaboratories.clonotype-enrichment.workflow": patch
"@platforma-open/milaboratories.clonotype-enrichment.model": patch
"@platforma-open/milaboratories.clonotype-enrichment.ui": patch
"@platforma-open/milaboratories.clonotype-enrichment.kind": patch
---

- Downsampling, enrichment, frequency and parent-enrichment steps request memory from the size of their input table instead of a fixed 16-32 GiB, so small datasets start sooner and large ones get the memory they need
- A step that runs out of memory now retries up to twice, each time with double the memory
- Small bug fixes and improvements
