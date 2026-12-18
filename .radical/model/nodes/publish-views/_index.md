---
id: "10b3c618-4c1e-4a3e-83fe-bfea333aafa0"
type: "process"
label: "Publish views"
children: "sequence"
order: 2
---

The CLI in the CI pipeline builds the denormalized views of one commit of a branch (main on merge, a change branch for live preview) incrementally, uploads them as a new Publication under the branch's prefix on the static server and switches the prefix's "current" pointer to it atomically, or keeps the previous Publication active when anything fails.
