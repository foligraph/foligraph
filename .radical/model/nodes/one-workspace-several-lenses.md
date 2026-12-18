---
id: "4513bead-3366-43fa-9f25-fe3c2e09c1ea"
type: "adr"
label: "One workspace, several lenses"
alternatives: "Repair each screen: the same action would still live in several places."
consequences: "A new lens or a new gesture is written once for entries and types. The types' hand-made arrangement (model/diagram.json) is no longer drawn; the file is left in the repository."
context: "The Studio had a map, a node in the middle, a tree with a form, a page drawing, a types canvas and a view form, each with its own way to add, link and save."
date: "2026-12-16"
decision: "We will draw entries and types through one adapter (a node with named groups of neighbours) and show them through lenses: path, nested, map, gallery, table and data. The address holds the level, the view, the lens and the path. The tree with the form, the types canvas, the view form and the side panel go."
status: "superseded"
---
