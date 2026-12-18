---
id: "3002fe38-4ff6-4c7a-8ae4-0099f913c152"
type: "scenario"
label: "Broken workflow refused"
given: "a .github/workflows/ci.yml whose job deploy needs tests while the workflow has only test, and a ci.yml whose gate job ci runs on success() and needs test but not lint"
then: "it names .github/workflows/ci.yml, deploy and tests; it refuses the gate for not running when a job failed and for not needing lint; and it finds no problem in .github/workflows/ci.yml, .github/workflows/release.yml and templates/github/workflows/foligraph.yml of this repository"
when: "the workflow check runs"
---
