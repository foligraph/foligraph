---
id: "ada368c9-c703-4b06-ad61-0d636a4ef2bd"
type: "requirement"
label: "Number matches the changes"
action: "number every release from the Conventional Commit types since the previous one, never by hand: MAJOR for a breaking change (MINOR while MAJOR is 0), MINOR for a feature, and PATCH for fixes only, each by exactly one step from the previous version"
ears_type: "ubiquitous"
rationale: "The number is a promise to everyone who upgrades: a breaking change in a minor or patch release breaks them without warning (Semantic Versioning 2.0.0, items 4, 6, 7 and 8). Computing it from Conventional Commits with release-please, and MINOR for a break while 0.x, are the model's decision (ADR Semantic versions)."
---
