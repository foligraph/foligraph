---
id: "e5d5c9a2-bd58-4fdb-9ba5-1a58646e4cfb"
type: "fitness-fn"
label: "Only published entry points used"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
measure: "repo-boundaries"
metrics: "boundaries.deep_imports == 0"
scope: "atomic"
trigger: "pull-request"
---

scripts/check-boundaries.mjs reads every import of every source file of each workspace package (src, test, e2e, scripts, app, components, lib; dist, out, .next and node_modules aside) with TypeScript's import scanner, and reports each import of another workspace package by a subpath its "exports" does not publish (@foligraph/core/internal, @foligraph/core/dist/x.js) and each relative path into another package's folder (../../core/src/index.js). It runs on every pull request in the job checks of ci.yml, its tests are bound here, and the sensor repo-boundaries counts the deep imports.

Threshold: 0 imports of another package past its published entry points.
