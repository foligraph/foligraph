---
id: "c53e7868-a923-4981-ab15-4aaeaf606174"
type: "fitness-fn"
label: "Concurrent edits merge by field"
cadence: "triggered"
characteristic: "functional-suitability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

Tests edit the same entry on main and on a change at once, in a real git repository (the helper) and through the fake GitHub and GitLab APIs (browser mode), then update the change: fields and relations changed on one side each merge without asking, the same field (or the same relation) changed on both sides becomes one field conflict on content/home/meta.json that the editor resolves, and the merged entry holds both sides' edits.

Threshold: 0 edits lost in a merge of main into a change; every field changed on both sides reported as a conflict, none changed on one side only.

Tool: Vitest (packages/studio-helper/test/git.test.ts, packages/studio-helper/test/browser-git.test.ts) on bare git repositories.
