---
id: "536cf2f9-bcb4-496b-95be-3ae6f52aedcc"
type: "fitness-fn"
label: "Graph library in one file"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

WebCola is imported by one file of the Studio, at one exact version, and only the graph lens, which is loaded when it is first seen, leads to it.

Threshold: 1 file that imports WebCola

Tool: Vitest (apps/studio/test/workbench.test.ts)
