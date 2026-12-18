---
id: "30c70111-4452-49f0-8780-8aa989410cdc"
type: "requirement"
label: "Publish on merge"
action: "run the CLI in the CI pipeline to build the content views of main and publish them to the static server"
ears_type: "event-driven"
rationale: "Publishing is a merge to main; there is no separate publish action."
trigger: "a change's pull/merge request is merged to main"
---
