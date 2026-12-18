---
id: "176e1878-bc3c-44ea-8c34-a985c60eb2e2"
type: "requirement"
label: "SDK checked against the publisher"
action: "plan a Publication of each example repository (acme-content, casino, app-demo) with the core, read every view, variant and fragment of it with the SDK, and fail the pull request when one is not read as it was published"
ears_type: "event-driven"
rationale: "What the SDK really relies on is only known by reading real Publications with it; a schema diff cannot see a change of meaning (microservices.io, Consumer-driven contract test). The three fixtures are the model's decision (ADR \"Additive changes, format version in the Publication\")."
trigger: "a pull request changes the core, the CLI or the SDK"
---
