---
id: "e7b9d757-80b5-4e97-a545-b43812fa2246"
type: "step"
label: "Edit a Content Entry"
children: "sequence"
condition: "for each Content Entry the Change creates or edits (one Change may group the edits of several entries, e.g. a campaign)"
order: 2
repeat: "1..n"
---

The editor changes the index.md body and meta.json fields of one Content Entry folder in the local working copy.
