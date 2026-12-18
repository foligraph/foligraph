---
id: "588a0b70-c788-46e9-b5db-f002f6a8d034"
type: "adr"
label: "Additive changes, format version in the Publication"
alternatives: |
  1. No format version, field-by-field tolerance in the SDK: cheaper, but a change of meaning cannot be detected.
  2. One prefix per format on the static server (/v1/, /v2/): readers pick their path, but every Publication is written twice.
  3. Pin the SDK to the publisher's version: simple, but every application must upgrade with every content repository.
concern: "api-evolution"
consequences: |
  • Applications upgrade the SDK when they choose; a publisher never writes a format their SDK cannot read without them being told by a typed error.
  • A breaking format change costs two releases: an SDK that reads both, then a publisher that writes the new one.
  • Content written for an older @foligraph/core stays valid until a major version, which brings its migration.
  • Foligraph cannot count who still uses a deprecated name: it runs in other people's repositories and CI, so the warning is the notice, and the removal release is the date.
context: "Foligraph has no HTTP API: its contracts with others are files and commands, used by people and programs released on their own schedule. They are: the published view format (current.json, the View Manifests, variants and fragments under objects/) that @foligraph/sdk and applications read, often an SDK released months before the publisher that writes it; the JSON Schemas of the content files (packages/core/schemas, published with @foligraph/core, which every content repository's files name in \"$schema\"); the configuration file foligraph.config.json (still read under its old name cms.config.json); the CLI's commands and options, run by the CI workflows of content repositories (templates/github/workflows); and the TypeScript types `foligraph types` generates. The forces: a renamed field in a manifest breaks every application whose SDK reads the old name, without warning; a schema that narrows makes yesterday's valid content fail its check; a renamed file or command breaks a repository nobody touched; and everything has to keep changing, so safe changes must be cheap and unsafe ones visible."
date: "2026-12-18"
decision: |
  Contracts change only by adding; what cannot be added is versioned, announced and kept working until a stated release.
  - The published format carries its version: the pointer holds `format` (PUBLICATION_FORMAT in packages/core/src/publication.ts, now 1; a pointer without it is format 1). Adding a field keeps the format. A change a reader would misread raises it, and the publisher writes the new format only once a released SDK reads it as well as the old: the SDK reads at most two formats (FORMATS in packages/sdk/src/index.ts) and refuses any other with UnsupportedFormatError ("upgrade @foligraph/sdk"), never misreading it. `foligraph publish` builds a prefix whose pointer has another format again in full.
  - The JSON Schemas of the content files only widen: a test compares the schemas the code makes with those of the last release, kept in packages/core/test/contract/<version>/ (0.1.0), and fails on a removed property or enum value, a new required property, a narrowed type or pattern, a tightened bound; a break needs a new major version of @foligraph/core with a `foligraph migrate` step, then a new baseline. The schemas published in the package are those the code makes.
  - The SDK is checked against what the core publishes for every example repository (fixtures/acme-content, casino, app-demo): every view, variant and fragment read back as published.
  - A deprecated name keeps working and warns until a stated release: cms.config.json is read, and every check (`foligraph check`, the Studio) warns "rename it foligraph.config.json" until Foligraph 1.0.0 (OLD_CONFIG_REMOVED_IN). A CLI command or option is deprecated the same way, with its removal release in the warning and the changelog.
  - What counts as breaking: Google AIP-180 (source, wire and semantic compatibility). Releases follow semver (ADR of the release concern).
status: "accepted"
---
