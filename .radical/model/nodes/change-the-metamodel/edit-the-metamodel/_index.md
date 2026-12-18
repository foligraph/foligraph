---
id: "576188ac-8811-4261-84d8-434f18d88d9d"
type: "step"
label: "Edit the Metamodel"
children: "sequence"
condition: "for each Content Type, Field or Relation Definition the user adds, changes or removes"
order: 2
repeat: "1..n"
---

The Studio writes the Metamodel JSON files of the working copy, validated against their JSON Schema.
