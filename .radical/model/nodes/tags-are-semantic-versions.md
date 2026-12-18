---
id: "e19fc1ee-0f3d-4465-a12f-39a745ffc74d"
type: "requirement"
label: "Tags are semantic versions"
action: "tag every release <component>-v<version>, where component is a package release-please-config.json releases and version a valid Semantic Versioning 2.0.0 version, and never tag one version of a component twice"
ears_type: "ubiquitous"
rationale: "Tools compare versions only when they follow the grammar, and a version published twice means two different things (Semantic Versioning 2.0.0, items 2 and 3). release-please-config.json as the list of components is the model's decision (ADR Release notes generated from Conventional Commits)."
---
