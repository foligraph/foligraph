---
id: "392ee914-1fd9-4153-8658-b588300e9fe7"
type: "requirement"
label: "Published releases never change"
action: "release every version once, never changing a published one, and ship any correction as a new version, with every release an immutable GitHub release whose tag cannot be moved and whose assets cannot be replaced"
ears_type: "ubiquitous"
rationale: "A release that can change after publication is no longer the one its users tested and installed (Semantic Versioning 2.0.0, item 3; GitHub Docs, Immutable releases). Immutable GitHub releases are the model's decision (ADR Semantic versions); npm itself never accepts a version twice."
---
