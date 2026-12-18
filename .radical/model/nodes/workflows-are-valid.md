---
id: "176aced0-6b02-4b55-872b-0e1c6cd69e2e"
type: "fitness-fn"
label: "Workflows are valid"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

The job actionlint of ci.yml runs actionlint v1.7.12 (go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.12) over .github/workflows and templates/github/workflows: syntax, expressions and their types, needs between jobs and the shell in run steps. The gate job ci needs it, so it blocks the merge. actionlint needs Go, which developers' machines may lack, so the same pull request also runs scripts/check-workflows.mjs in the job checks: it reads every workflow with scripts/lib/yaml.mjs and fails on a job that needs a job the workflow does not have, on a ci.yml without a job that runs actionlint, and on the other rules of the pipeline. The tests bound here run that check on a wrong workflow and on this repository's; actionlint's own result is seen only in CI.

Threshold: 0 actionlint findings and 0 problems from scripts/check-workflows.mjs in .github/workflows and templates/github/workflows.
