---
id: "12259c81-e2ba-4a50-a8d8-d0cfbba823ca"
type: "step"
label: "Publish the branch preview"
children: "sequence"
condition: "where live preview is enabled for the repository, on each commit pushed to the branch"
order: 3
repeat: "0..n"
---

The CI pipeline runs "Publish views" for the branch, under its own preview prefix on the static server.
