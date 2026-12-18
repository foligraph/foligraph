---
id: "90af76c0-75ed-47f3-a15f-99b0a7b0087a"
type: "requirement"
label: "No lost updates"
action: "keep the other writer's commit on the branch, refuse this commit with 409 \"push-failed\" without ever forcing the branch, and keep this writer's commit or edits in their working copy until they update the change"
ears_type: "unwanted-behaviour"
rationale: "A write that overwrites the branch loses the other writer's commit (a lost update); git refuses a push that is not a fast forward, GitHub a ref update without force, and on GitLab the tip is checked before the commit. The status 409 and the code \"push-failed\" are the model's decision (ADR \"A branch moves only from its tip\")."
unwanted_condition: "a writer commits to a change branch from a tip that another writer (another editor, tab or machine) has moved on since"
---
