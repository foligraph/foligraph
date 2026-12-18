---
id: "205ca6cb-3890-48f2-9d27-8525c2f9e97b"
type: "requirement"
label: "Parts meet through APIs"
action: "let a workspace package use another only through the entry points that package publishes in its \"exports\" (its package name alone when it has none), never by a relative path into the other package's folder, tests included, with 0 such deep imports, checked on every pull request by scripts/check-boundaries.mjs"
ears_type: "ubiquitous"
rationale: "A package whose internals others reach into cannot change them alone, and the published tarball holds only what its entry points expose (Node.js, package entry points; Fowler, PublishedInterface). 0 deep imports is the model's decision (ADR \"Declared dependencies only\")."
---
