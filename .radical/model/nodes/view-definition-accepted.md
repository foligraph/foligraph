---
id: "00a74011-fe7c-4c39-a14d-5ecc4430286a"
type: "scenario"
label: "View definition accepted"
given: "the View Definition \"views/home.json\" naming the root \"home\", depth 2, the relations \"children\" and \"author\" and the Fields \"title\" and \"summary\""
then: "\"home\" is accepted as a declarative projection over the content graph"
when: "the CLI validates the view definitions"
---
