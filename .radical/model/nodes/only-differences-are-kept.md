---
id: "8228a736-54b9-4300-a6c2-66c6e1869d19"
type: "fitness-fn"
label: "Only differences are kept"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

Tests of the core take an entry based on another apart into what it says itself and put it together again, for every order, hidden and replaced target, and compare an incremental build after a change of the base with a full one.

Threshold: 0 differences between the list written and the list read back; 0 files that differ between the incremental and the full build

Tool: Vitest
