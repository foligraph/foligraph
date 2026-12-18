---
id: "3bd92816-b9d0-4adb-98ad-4c5c14c13d41"
type: "fitness-fn"
label: "Main only via approved PR"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
scope: "holistic"
trigger: "pull-request"
---

Foligraph never puts anything on main of a content repository except by merging a review request that the required reviewers approved and whose checks passed. The helper refuses to push main (packages/studio-helper/src/git.ts). The Studio puts the first edit made on main on a new change. Merge stays disabled while an approval the hosting requires is missing, and a merge goes through the hosting's merge API, after which the change branch is deleted. The tests bound to this fitness function show all three. The ruleset of the content repository's main (no direct pushes, required approvals) belongs to its owners on GitHub or GitLab. Foligraph cannot measure it from here.
