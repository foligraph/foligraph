---
id: "0731d476-9002-4ffd-85fe-24cc716fc9a6"
type: "requirement"
label: "Updates pass the same checks"
action: "run every job of .github/workflows/ci.yml on every dependency update pull request, by Renovate or by hand (labelled dependencies), and merge an update on its own only through its pull request once the required gate job ci passed (automergeType pr with platformAutomerge), never skipping the checks (ignoreTests)"
ears_type: "ubiquitous"
rationale: "An update is a code change made by someone else; only the full build proves it safe, and automerge is only as safe as that build (Fowler, Continuous Integration; Renovate docs, Automerge: only with good test coverage). The gate job ci, automergeType pr and platformAutomerge are the model's decision."
---
