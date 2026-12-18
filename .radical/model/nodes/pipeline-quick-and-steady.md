---
id: "bf8743b4-6bbb-4b9a-ba16-db521949f7ba"
type: "fitness-fn"
label: "Pipeline quick and steady"
cadence: "triggered"
characteristic: "performance-efficiency"
invocation: "automated"
measure: "github-actions"
metrics: |
  ci.pr.duration.p90 <= 15 min
  ci.main.success.rate >= 90 %
  ci.rerun.rate <= 5 %
scope: "holistic"
trigger: "nightly"
---

Every night radical sense github-actions reads the GitHub Actions runs of the last 30 days and the model judges them: the wall time of a pull-request commit's runs at the 90th percentile, the share of commits on main whose runs all succeeded, and the share of runs that needed a second attempt. A slow pipeline is worked around and a flaky one teaches people to press Re-run, so both are findings. Until the repository is on GitHub with runs to read, nothing measures these and the conditions stay unmeasured.

Threshold: p90 of a pull-request commit at most 15 minutes; at least 90 % of the commits on main green; at most 5 % of runs rerun.
