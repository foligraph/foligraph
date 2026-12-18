---
id: "014bc320-94a0-4858-8241-2bbb588952d5"
type: "fitness-fn"
label: "Undone to the letter"
cadence: "triggered"
characteristic: "reliability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

Each kind of edit (a value, a link, a new or deleted entry, another folder, a view, a type, a field) leaves the content valid, and undoing it puts every file back.

Threshold: 0 files that differ after undo, 0 errors after the edit

Tool: Vitest (apps/studio/test/studio.test.ts)
