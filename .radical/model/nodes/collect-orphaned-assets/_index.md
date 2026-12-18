---
id: "94da46a7-cb27-4384-bb72-33dc9e179f4b"
type: "process"
label: "Collect orphaned assets"
children: "sequence"
order: 4
---

The scheduled asset cleanup of the CLI in the CI pipeline deletes from the object storage the Assets that no Content Entry on any branch refers to, keeping those uploaded within the repository's grace period.
