---
id: "84f29573-8f9e-4737-a6d5-fc64f15ba647"
type: "step"
label: "Switch the current pointer"
children: "sequence"
condition: "every file of the new Publication is uploaded"
order: 1
repeat: "1"
---

The CLI switches the prefix's "current" pointer to the new Publication in one write; the previous Publication is superseded.
