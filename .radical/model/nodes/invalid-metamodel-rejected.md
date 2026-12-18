---
id: "2a00e378-0137-4a34-8655-486b2a3c0939"
type: "scenario"
label: "Invalid metamodel rejected"
given: "a Change whose Metamodel JSON gives the Field \"title\" an unknown data type \"txt\""
then: "the Check Run fails with the JSON Schema error at the path of the Field \"title\""
when: "the CLI validates it against the Metamodel's JSON Schema"
---
