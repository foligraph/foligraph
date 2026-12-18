---
id: "893b8f87-0a15-48d7-9219-033d0c57416b"
type: "fitness-fn"
label: "Publish takes the packed tarball"
cadence: "triggered"
characteristic: "reliability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

scripts/check-workflows.mjs reads every workflow under .github/workflows and templates/github/workflows and fails when a job runs npm publish outside release.yml, publishes a folder instead of a .tgz path, publishes without --provenance, builds, installs or packs in the job that publishes, checks the sources out there, or does not take the artifact of the job that packed it (needs and a download-artifact step). It runs in the job checks of ci.yml on every pull request; the tests bound here run it on a wrong publish job and on the real release.yml, whose job publish needs pack and publishes release-artifacts/$tarball.

Threshold: 0 publishing jobs that build, check out or publish anything but the tarballs of the job pack; 0 npm publish runs outside release.yml.
