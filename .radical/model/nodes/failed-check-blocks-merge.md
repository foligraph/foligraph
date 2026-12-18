---
id: "1e9b37c7-d2d4-41fc-bc5e-a91b9d315fb9"
type: "requirement"
label: "Failed check blocks merge"
action: "block the merge of the change's pull/merge request and report each failure, with the entry and field it concerns, on the pull/merge request"
ears_type: "unwanted-behaviour"
rationale: "Invalid content never reaches main and so is never published."
unwanted_condition: "a CI check of a change fails"
---
