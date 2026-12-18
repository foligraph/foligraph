---
id: "c6eead34-738d-42c7-8830-e159edd19c24"
type: "fitness-fn"
label: "No finding past its deadline"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
measure: "repo-audit"
metrics: "deps.vulnerabilities.overdue == 0"
scope: "holistic"
trigger: "nightly"
---

Every night the sensor repo-audit (scripts/sensors/repo-audit.mjs) runs pnpm audit --json over pnpm-lock.yaml and judges each advisory with scripts/audit.mjs: a critical one open more than 7 days after its publication, or a high one more than 30 days, is overdue, unless scripts/vulnerability-statements.json holds a reviewed not-affected statement for it. The tests bound here check the deadlines and the statements. When the registry cannot be reached the sensor measures nothing.

Threshold: 0 critical advisories open over 7 days and 0 high ones open over 30 days without a reviewed statement.
