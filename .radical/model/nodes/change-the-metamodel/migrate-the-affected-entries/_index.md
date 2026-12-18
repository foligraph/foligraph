---
id: "b7e4a714-9bb4-4c55-b83d-c589bcec53b0"
type: "step"
label: "Migrate the affected entries"
children: "choice"
condition: "for each breaking change (a Field removed or renamed, or its type changed) that leaves existing Content Entries not matching the Metamodel"
order: 3
repeat: "0..n"
---

The Studio/CLI lists the affected Content Entries and proposes one migration; the editor applies it on the same branch, or declines it and the CI check blocks the merge.
