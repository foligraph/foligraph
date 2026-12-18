---
id: "f6647dd6-c51f-438a-a5b0-7aef5fcf6442"
type: "step"
label: "Resolve merge conflicts"
children: "sequence"
condition: "when the Change's branch conflicts with main (another Change edited the same fields and was merged first)"
order: 5
repeat: "0..1"
---

The Studio shows the conflicting entries and fields; the editor picks the values and commits the resolution on the branch, which runs the checks again.
