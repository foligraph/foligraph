---
id: "1c068979-5bd5-427f-98a0-9801f4e37ae2"
type: "fitness-fn"
label: "Open-source licenses"
cadence: "triggered"
characteristic: "other"
invocation: "automated"
measure: "repo-licenses"
metrics: "deps.license.violations == 0"
scope: "holistic"
trigger: "pull-request"
---

The production dependencies of every workspace package (pnpm licenses list --json --prod: what the published packages, the Studio and the website are built from) carry only licences scripts/license-policy.json allows, or a recorded exception with its reason. scripts/licenses.mjs judges SPDX expressions (an OR passes when one licence is allowed, an AND when all are) and runs in the job checks of ci.yml; the sensor repo-licenses counts the violations; the tests bound here prove that a GPL dependency is refused and that the repository has none.

Threshold: 0 production dependencies with a licence the policy neither allows nor excepts.
