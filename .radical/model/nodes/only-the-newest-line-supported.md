---
id: "ad85253f-97fe-452e-bbe7-2088c86682fd"
type: "fitness-fn"
label: "Only the newest line supported"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

scripts/check-release.mjs reads the Supported versions table of SECURITY.md and fails unless it lists exactly the line of the packages' current version as supported (a line is one MINOR while the version is 0.x, one MAJOR from 1.0.0 on); once there are release tags, it dates each release from its tag and fails on a release published on a line after the next newer line's first release. It runs in the job checks of ci.yml on every pull request and in the job pack of release.yml; the tests bound here run it on wrong tables and releases and on this repository's SECURITY.md (0.1.x).

Threshold: SECURITY.md lists exactly the newest line as supported; 0 releases on an older line after a newer line started.
