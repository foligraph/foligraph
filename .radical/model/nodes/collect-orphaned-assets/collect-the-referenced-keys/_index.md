---
id: "22de1f74-eeb7-405c-8db8-0317ea7cf82b"
type: "step"
label: "Collect the referenced keys"
children: "sequence"
condition: "for each branch of the repository (main and every change branch)"
order: 1
repeat: "1..n"
---

The CLI reads the Asset keys that the Content Entries on the branch refer to.
