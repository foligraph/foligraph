---
id: "d48e680a-f48f-415c-a0be-12c744d6a057"
type: "fitness-fn"
label: "OpenSSF Scorecard"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
measure: "repo-scorecard"
metrics: |
  scorecard.score >= 7
  scorecard.check{name=Dangerous-Workflow} >= 10
  scorecard.check{name=Token-Permissions} >= 10
  scorecard.check{name=Branch-Protection} >= 8
scope: "holistic"
trigger: "weekly"
---

.github/workflows/scorecard.yml runs OpenSSF Scorecard weekly and on every push to main, publishes the result and fails when the scores below are not met. The sensor repo-scorecard (scripts/sensors/repo-scorecard.mjs) reads the repository's public Scorecard result for the GitHub remote origin, or a result file given with --results, and measures the overall score and each check's score; the model judges them. Branch-Protection reaches 8 with one required approving review, a required status check and no force pushes. Until the repository is on GitHub with a published result, the sensor measures nothing and the conditions stay unmeasured.

Threshold: overall score at least 7; Dangerous-Workflow and Token-Permissions 10; Branch-Protection at least 8.
