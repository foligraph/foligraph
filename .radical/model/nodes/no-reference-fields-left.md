---
id: "9947ba4c-a0ac-4a05-9b15-1f69448fa254"
type: "fitness-fn"
label: "No reference fields left"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

Every example repository passes cms check, so no content type keeps a reference field or a children list (the old format is an error), and cms migrate relations finds nothing to do.

Threshold: 0 findings from cms check and 0 changes from cms migrate relations --dry-run in fixtures/acme-content, fixtures/app-demo and fixtures/casino

Tool: Vitest (packages/core/test/casino.test.ts and relations.test.ts) and the cms CLI
