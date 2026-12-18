---
id: "9e480389-b785-4768-a3fd-1dab6b5df5bb"
type: "fitness-fn"
label: "Renovate automerges only safe updates"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

scripts/check-renovate.mjs works out from renovate.json what Renovate does with an update, applying its rules as Renovate does (the top-level settings, then every matching packageRule in order), and checks the decision: a patch or minor update of a 1.x package merges on its own at 3 days old, not at 2; a major update and any update of a 0.x package does not, labelled major-update or pre-1.0; no automerge rule reaches past patch and minor updates of stable packages; minimumReleaseAge is 3 days; lockfile maintenance runs weekly. It runs in the job checks of ci.yml; the tests bound here run it on the real file and on a wrong one. Renovate's own renovate-config-validator is not run: it would need Renovate installed.

Threshold: renovate.json automerges only patch and minor updates of packages at 1.0.0 or above, after 3 days; 0 other automerge rules.
