---
id: "edf96603-c15d-44db-babb-fe0d7c2af21c"
type: "step"
label: "Run the CI checks"
children: "sequence"
condition: "each time the Review Request is opened or a commit is pushed to its branch"
order: 1
repeat: "1..n"
---

The CI pipeline runs the CLI: a Check Run validates the Metamodel and View Definitions against their JSON Schema, the content against the Metamodel, the links between entries and the Asset references, and rejects committed binaries.
