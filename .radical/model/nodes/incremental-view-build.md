---
id: "23941021-86ec-49eb-af19-82522ce74a85"
type: "requirement"
label: "Incremental view build"
action: "rebuild and upload only the built views, variants and fragments that the entries, metamodel and view definitions changed since that publication affect, and reuse the rest, so that publishing a repository of up to 10,000 entries takes at most 1 minute from the merge to the views on the static server"
ears_type: "event-driven"
rationale: "The publish time limit requires an incremental build from the start."
trigger: "the CLI builds the views of a commit that has an earlier publication on the same branch"
---
