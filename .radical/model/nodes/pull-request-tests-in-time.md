---
id: "53127db8-4751-4a62-a07e-789bbcc7d6ab"
type: "fitness-fn"
label: "Pull-request tests in time"
cadence: "triggered"
characteristic: "performance-efficiency"
invocation: "automated"
measure: "repo-tests"
metrics: "tests.duration <= 600 s"
scope: "holistic"
trigger: "pull-request"
---

The job of .github/workflows/ci.yml that runs Vitest has timeout-minutes: 10, so a slow suite fails instead of quietly growing, and the gate job ci, the check main requires, fails unless it succeeded; scripts/check-workflows.mjs refuses a test job without that limit (the tests bound here). The sensor repo-tests times the whole Vitest run (about 1 minute on 2026-12-18).

Threshold: the whole Vitest run within 600 s; the test job stops after at most 10 minutes.
