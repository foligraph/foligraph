---
id: "89083a4c-d37d-48e0-93ae-626014b3cfbd"
type: "step"
label: "Keep the previous Publication"
children: "sequence"
condition: "building or uploading the new Publication failed"
order: 2
repeat: "1"
---

The "current" pointer is left untouched, so the previous Publication stays active; the CI pipeline reports the failure and can be run again.
