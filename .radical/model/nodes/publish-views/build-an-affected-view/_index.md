---
id: "52dfa180-682d-4a75-8a8c-1a001f0d97b1"
type: "step"
label: "Build an affected view"
children: "sequence"
condition: "for each View Definition the commit affects"
order: 2
repeat: "0..n"
---

The CLI denormalizes one View Definition into a Built View.
