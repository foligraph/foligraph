---
id: "8b245cc4-d957-49ce-939c-ae1dc397beed"
type: "fitness-fn"
label: "Only publish switches the pointer"
cadence: "triggered"
characteristic: "reliability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

A rule over the code of every package and app (packages/*/src, apps/*/app, lib and components; not tests) fails the build when a file other than packages/cli/src/commands/publish.ts writes the pointer of a Publication (a put of POINTER_FILE or current.json), or when a file other than packages/cli/src/store.ts and packages/studio-helper/src/assets.ts imports the S3 client: a second writer of the static server would publish what was not built from a commit.

Threshold: 1 writer of the pointer (foligraph publish), 2 files that talk to S3; 0 others.

Tool: Vitest (scripts/test/runtime-rules.test.ts).
