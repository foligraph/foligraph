---
id: "7376366a-dbf9-4b38-8ff3-95189789f2ca"
type: "requirement"
label: "CI checks on Review Request"
action: "run the CLI in the CI pipeline to check the change: validate the schema and the content against it, check links between entries, and check the referenced assets"
ears_type: "event-driven"
rationale: "Automatic checks are part of the approval flow, next to the reviewers."
trigger: "a pull/merge request of a change is opened or updated"
---
