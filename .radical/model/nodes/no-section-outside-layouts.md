---
id: "35c5d307-c93a-450c-8878-76d282bbba68"
type: "fitness-fn"
label: "No section outside layouts"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

In the casino example no composition leads from a page to a section but one that goes into the layout, and every page with sections has a layout with a place for them.

Threshold: 0 compositions from a page to a section without "into", 0 pages whose sections have no place

Tool: Vitest (packages/core/test/casino.test.ts)
