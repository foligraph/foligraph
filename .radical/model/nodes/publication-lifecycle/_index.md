---
id: "f70c9ac7-ae22-459a-ab0e-eeccd50ebfec"
type: "state-machine"
label: "Publication Lifecycle"
---

The lifecycle of one Publication: a build of the views of one commit of a branch, published under that branch's prefix on the static server. A Publication of main starts on MergedToMain; a preview Publication starts on BranchPushed where live preview is enabled (none otherwise). It becomes active only after the full upload, by an atomic switch of the prefix's "current" pointer; a failure leaves the previous one active.
