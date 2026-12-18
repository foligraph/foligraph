---
id: "2ab4562e-fd21-44e2-a4ee-93bd2a000115"
type: "requirement"
label: "Pipeline defined as code"
action: "define its whole pipeline (tests, checks, packing and publishing) in workflow files under .github/workflows, changed only through pull requests, where ci.yml runs on every pull request and ends in the gate job ci, which needs every other job of ci.yml and fails unless all of them succeeded (or, on a push to main of a tree a pull request already passed, were skipped), and where every workflow passes actionlint"
ears_type: "ubiquitous"
rationale: "A pipeline that is code is reviewed, versioned and rebuilt like what it builds; one configured by hand drifts where nobody sees it (Humble, Farley: Continuous Delivery). GitHub reports a skipped job as a success, so only a gate that runs always and checks every result keeps a failure from turning green. The folder .github/workflows and actionlint are the model's decision (ADR Pipeline as code)."
---
