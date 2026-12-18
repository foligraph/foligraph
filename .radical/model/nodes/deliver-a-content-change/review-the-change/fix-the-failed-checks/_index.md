---
id: "449b15ac-23b2-4943-ba94-3ca356fc8e00"
type: "step"
label: "Fix the failed checks"
children: "sequence"
condition: "each time a Check Run fails: the merge stays blocked and the Studio shows each failure with its entry and field"
order: 2
repeat: "0..n"
---

The editor corrects the named entries and fields on the branch; the push runs the checks again.
