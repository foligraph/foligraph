---
id: "74091857-b72b-4c05-8063-89170a560ed1"
type: "requirement"
label: "Live preview per branch"
action: "build the views of each change branch in the CI pipeline and publish them under a separate preview prefix of that branch on the static server, so that the SDK can read the change's data instead of main's"
ears_type: "optional"
feature: "live preview is enabled for the repository"
rationale: "In a headless CMS the preview is of the data, not of a finished application that reads it; a live preview is the branch's data published separately."
---
