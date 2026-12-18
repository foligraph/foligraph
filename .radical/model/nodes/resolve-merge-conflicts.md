---
id: "9ef33b1b-156d-4396-a77a-324f6f1a8c07"
type: "requirement"
label: "Resolve merge conflicts"
action: "show the conflicting entries and fields in the Studio and let the editor resolve them on the change's branch"
ears_type: "unwanted-behaviour"
rationale: "Branch per change means parallel changes to one entry; editors must resolve conflicts without git tools."
unwanted_condition: "a change's branch conflicts with main"
---
