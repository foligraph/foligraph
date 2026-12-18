---
id: "49ab6ee5-de3e-48f8-b950-c639ff2bc78d"
type: "requirement"
label: "Notes list every change"
action: "list in the CHANGELOG.md of each released package every feat, fix and perf commit merged since the previous release, each with its pull request number or its short commit SHA"
ears_type: "event-driven"
rationale: "Generated notes are worth having only when they are complete (Conventional Commits 1.0.0; Google SRE book, Release Engineering: a report of all changes contained in a release). feat, fix and perf as the types every release lists are the model's decision (ADR Release notes generated from Conventional Commits)."
trigger: "a release is cut"
---
