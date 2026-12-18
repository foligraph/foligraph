---
id: "9059fd6b-1e81-448f-976d-f6f04a4a45d1"
type: "fitness-fn"
label: "Content schemas only widen"
cadence: "triggered"
characteristic: "compatibility"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

In every pull request a test compares the JSON Schemas of the content files as the code makes them (contentTypeSchema, relationTypeSchema, viewDefinitionSchema, metaSchema, configSchema in packages/core/src/schemas.ts) with those of the last release, kept in packages/core/test/contract/0.1.0/, and fails on any change that makes a file valid before invalid: a removed property (where others are not allowed) or enum value, a newly required property, a narrowed type, a changed pattern or const, a tightened bound, an option removed. A second test shows the comparison names each kind of break and passes an added optional property. A break needs a new major version with a migration and a new baseline.

Threshold: 0 breaks between the released schemas and the pull request.

Tool: Vitest (packages/core/test/contract.test.ts).
