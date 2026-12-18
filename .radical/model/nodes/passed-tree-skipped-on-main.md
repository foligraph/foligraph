---
id: "6527d182-48b9-43c3-aa22-72f50d80e3a7"
type: "scenario"
label: "Passed tree skipped on main"
given: "ci.yml passed on a pull request of this repository and kept the record ci-passed-<tree>"
then: "the jobs are skipped only for the same tree passed on a pull request of this repository, and run in every other case"
when: "a push to main has that tree, or another tree, or the record comes from a fork, a failed run, a run that is not ci.yml on a pull request, or has expired"
---
