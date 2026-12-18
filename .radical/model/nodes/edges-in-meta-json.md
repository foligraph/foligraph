---
id: "e1448da2-1f23-4294-8ccf-8a36dbe84788"
type: "scenario"
label: "Edges in meta.json"
given: "entries whose meta.json holds edges under \"relations\", some with edge properties"
then: "wrong targets, counts and properties are reported; edges are kept on save, rewritten on move, embedded with their properties, and followed backwards by inverse name"
when: "they are checked, edited, moved and resolved into views"
---
