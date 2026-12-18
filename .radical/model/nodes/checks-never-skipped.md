---
id: "063e173b-abe2-408e-b0df-0a2d21bcbe3f"
type: "scenario"
label: "Checks never skipped"
given: "renovate.json and the ci.yml of this repository"
then: "every automerge rule merges through the pull request (automergeType pr, platformAutomerge) once the gate job ci passed, none sets ignoreTests, and ci.yml runs on every pull request"
when: "an update would merge on its own"
---
