---
id: "72f25509-d966-4476-aa10-029b8b3a1a64"
type: "requirement"
label: "Failed publication"
action: "keep the previous Publication of the prefix active, report the failure in the CI pipeline and let the pipeline be run again"
ears_type: "unwanted-behaviour"
rationale: "A failed publish must not take content offline or leave it half-updated."
unwanted_condition: "building or uploading a new Publication fails"
---
