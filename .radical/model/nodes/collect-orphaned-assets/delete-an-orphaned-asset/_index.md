---
id: "453b76b7-41c2-4b29-b6f9-c364f34ecba9"
type: "step"
label: "Delete an orphaned Asset"
children: "sequence"
condition: "for each stored Asset whose key no branch refers to and whose upload is older than the repository's grace period"
order: 3
repeat: "0..n"
---

The CLI deletes the Asset from the object storage.
