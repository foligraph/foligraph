---
id: "70e64cb5-f775-41ab-9a49-3a72e1035d7d"
type: "fitness-fn"
label: "The gate is required on main"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
measure: "github-actions"
metrics: "ci.required-checks >= 1"
scope: "atomic"
trigger: "nightly"
---

The gate job ci of .github/workflows/ci.yml needs every other job of the workflow, runs with if: always() and fails unless every result is success, so a failed job and the skipped jobs after it cannot pass as green. The one exception is a push to main whose tree a pull request of this repository already passed (requirement A passed tree not tested again): the job tree found the run, so the other jobs are skipped on purpose. scripts/check-workflows.mjs checks that on every pull request (the tests bound here run it on wrong gates and on the real ci.yml). That the rules of main require ci is measured every night by radical sense github-actions, which counts the required status checks of main (classic branch protection and rulesets together); until the repository is on GitHub and its rules are set, nothing measures it and the condition stays unmeasured.

Threshold: at least 1 required status check on main (ci); 0 jobs of ci.yml the gate does not need.
