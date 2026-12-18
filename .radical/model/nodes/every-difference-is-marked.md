---
id: "cff73bbe-5c9a-40e8-9e6c-35cd6fdba358"
type: "fitness-fn"
label: "Every difference is marked"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "holistic"
trigger: "pull-request"
---

For two versions of the casino example that differ in fields, texts, links, order, places, types and views, every file that differs is told by a mark in the one graph or is in the count of other files, and two equal versions have no mark.

Threshold: 0 files that differ without a mark

Tool: Vitest (apps/studio/test/compare.test.ts)
