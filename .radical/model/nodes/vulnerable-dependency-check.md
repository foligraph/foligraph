---
id: "dd3921fe-6a21-4469-812c-c022beec20e0"
type: "fitness-fn"
label: "Vulnerable dependency check"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
measure: "repo-audit"
metrics: "deps.vulnerabilities.blocking == 0"
scope: "holistic"
trigger: "pull-request"
---

The job checks of ci.yml runs node scripts/audit.mjs on every pull request: pnpm audit --json over pnpm-lock.yaml, where a high or critical advisory with a fixed version blocks (the step fails) and lower advisories or those without a fix only warn; an advisory with a reviewed not-affected statement in scripts/vulnerability-statements.json does not block. The sensor repo-audit counts the blocking findings on each pull request for the model. The tests bound here check what blocks and what warns.

Threshold: 0 high or critical advisories with a fixed version in pnpm-lock.yaml without a reviewed statement.
