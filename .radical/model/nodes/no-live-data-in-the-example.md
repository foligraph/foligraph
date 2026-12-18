---
id: "7c0679cc-71ab-467b-a5f1-6b3b3059eb7b"
type: "fitness-fn"
label: "No live data in the example"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

The content types and relation types of the casino example have a required platform key where something lives in the platform, and no field or edge property for live data or for numbers the platform calculates with.

Threshold: 0 fields or edge properties named like an amount, balance, stake, return to player, limit, fee, ranking, opening hours, wagering requirement, deposit or contribution

Tool: Vitest (packages/core/test/casino.test.ts)
