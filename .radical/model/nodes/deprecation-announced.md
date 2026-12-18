---
id: "cee18d38-9480-40c4-939c-d5e019683218"
type: "requirement"
label: "Deprecation announced"
action: "keep it working, and warn in every check with its replacement and the release that stops supporting it (cms.config.json: rename it foligraph.config.json, read until Foligraph 1.0.0)"
ears_type: "event-driven"
rationale: "Users need notice they see in their own check run and a release they can plan for; Foligraph runs in their repositories and cannot count who still uses an old name, so the warning is the notice. Foligraph 1.0.0 is the model's decision (ADR \"Additive changes, format version in the Publication\")."
trigger: "a file name, a command or an option of Foligraph is deprecated (now the configuration's old name cms.config.json)"
---
