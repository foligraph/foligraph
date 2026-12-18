---
id: "a8fea848-6b5c-4545-9c0a-24f1170b0424"
type: "step"
label: "Find what the commit changed"
children: "sequence"
order: 1
repeat: "1"
---

The CLI compares the commit with the commit of the active Publication of the branch's prefix and finds the Built Views, variants and Fragments the changed Content Entries, Metamodel and View Definitions affect; with no earlier Publication, every view is affected.
