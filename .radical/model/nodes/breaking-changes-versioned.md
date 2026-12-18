---
id: "eda134fb-e797-446d-8c54-cdcc8da1abd8"
type: "requirement"
label: "Breaking changes versioned"
action: "fail the pull request unless the change comes with a new major version of @foligraph/core and its `foligraph migrate` step (the schemas) or a new Publication format (the view format), so that no breaking change reaches a released version"
ears_type: "unwanted-behaviour"
rationale: "Adding is safe; anything else breaks a content repository or an application that has not changed (Google AIP-180 lists the changes that break source, wire and semantic compatibility). The comparison with the schemas of the last release is the model's decision (ADR \"Additive changes, format version in the Publication\")."
unwanted_condition: "a pull request removes a property or an enum value of the content files' JSON Schemas, makes a property required, narrows a type, a pattern or a bound, or changes the published view format so that a released SDK would misread it"
---
