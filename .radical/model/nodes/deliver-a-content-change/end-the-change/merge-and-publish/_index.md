---
id: "bb937c92-68d2-4db4-9d93-ddf5527a514a"
type: "step"
label: "Merge and publish"
children: "sequence"
condition: "the latest Check Run passed, all required reviewers approved and the branch does not conflict with main"
order: 1
repeat: "1"
---

The Change lands on main, is published and cleaned up.
