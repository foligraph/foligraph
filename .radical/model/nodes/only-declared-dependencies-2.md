---
id: "80b19206-a46f-42da-8ab0-fe29db149003"
type: "fitness-fn"
label: "Only declared dependencies"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
measure: "repo-boundaries"
metrics: "boundaries.undeclared == 0"
scope: "atomic"
trigger: "pull-request"
---

Each workspace package declares in its package.json (dependencies, devDependencies or peerDependencies, as workspace:*) the packages it may use; scripts/check-boundaries.mjs reports every import of a workspace package that the importing package does not declare, naming the file and both packages. A new dependency is a one-line change to package.json (and pnpm-lock.yaml), visible in review. It runs on every pull request in the job checks of ci.yml, its tests are bound here, and the sensor repo-boundaries counts the undeclared imports.

Threshold: 0 imports of a workspace package its importer does not declare.
