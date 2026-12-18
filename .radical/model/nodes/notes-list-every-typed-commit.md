---
id: "c71cefb1-0694-407d-9709-f2f6d28b4d58"
type: "fitness-fn"
label: "Notes list every typed commit"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "release"
---

scripts/check-release.mjs, once the repository has release tags (<component>-v<version>), lists the commits between the latest release of each component and the one before it (git log) and looks for each feat, fix and perf commit in the CHANGELOG.md section of the latest version, by the pull request number its subject ends with, or else by its short SHA; it fails naming every commit the notes leave out. It runs in the job checks of ci.yml on every pull request and in the job pack of release.yml before packing. The tests bound here run it on commit lists and on a temporary git repository with two release tags. While the repository has no tags yet the check has nothing to compare.

Threshold: 0 feat, fix or perf commits between the previous and the latest release missing from the latest release's notes.
