---
id: "de3c41f5-c83d-4ca1-95d7-4ba1f03d42b7"
type: "fitness-fn"
label: "No dependency cycles"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
measure: "repo-boundaries"
metrics: "boundaries.cycles == 0"
scope: "atomic"
trigger: "pull-request"
---

scripts/check-boundaries.mjs builds the graph of the workspace packages from the workspace packages each package.json declares and from the imports it finds, and lists every elementary cycle through it, naming each package on the cycle. It runs on every pull request in the job checks of ci.yml, its tests are bound here, and the sensor repo-boundaries counts the cycles.

Threshold: 0 cycles between the packages of the workspace.
