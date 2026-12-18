---
id: "2575d2c3-46a6-4adc-b0e9-84af296bd191"
type: "entity"
label: "Content Entry"
kind: "aggregate-root"
---

One node of the content tree: a folder holding index.md (Markdown body) and meta.json (field values, references to other entries, asset references). Its subfolders are its child entries; its path is its identity.
