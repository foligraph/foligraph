---
id: "6a8ad63a-cf6b-448d-8300-cdbd78ed2400"
type: "step"
label: "Fix the View Definitions"
children: "sequence"
condition: "for each View Definition that names a Field or relation the change removed or renamed"
order: 4
repeat: "0..n"
---

The editor updates the View Definition in the Studio; otherwise the Check Run fails naming the unknown Field.
