---
id: "7d6b5976-91d0-4927-8baf-94ce997d8ec4"
type: "fitness-fn"
label: "SDK reads every fixture"
cadence: "triggered"
characteristic: "compatibility"
invocation: "automated"
scope: "holistic"
trigger: "pull-request"
---

The contract between the publisher and its readers, checked from the reader's side in every pull request: for each example repository (fixtures/acme-content, casino, app-demo) the core plans a Publication, and the SDK reads it from a fake static server: the Publication's commit and branch, every view and every variant equal to the published object, every manifest, every subtree fragment equal to its object, every depth and field-group fragment through a selective read whose entries are those of the full variant, with GET requests only.

Threshold: 100 % of the views, variants and fragments of the 3 fixtures read back as published.

Tool: Vitest (packages/sdk/test/fixtures.test.ts).
