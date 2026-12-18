---
id: "43010922-b7c5-4bad-b713-8404279df107"
type: "requirement"
label: "Fast tests on every change"
action: "run the unit and integration tests (npx vitest run) in the test job of .github/workflows/ci.yml, which stops after at most 10 minutes, and block the merge through the gate job ci when any test fails or the job runs out of time"
ears_type: "event-driven"
rationale: "Feedback that takes longer than about ten minutes is no longer waited for, and changes pile up untested (Fowler, Continuous Integration: keep the build fast). The limit of 10 minutes and the gate job ci are the model's decision (the run takes about 1 minute on 2026-12-18)."
trigger: "a pull request is opened or updated"
---
