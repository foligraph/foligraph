---
id: "648191cd-4156-4422-9393-110e962e32d1"
type: "requirement"
label: "A passed tree not tested again"
action: "skip every job of ci.yml that tests or checks the code and pass the gate job ci on the record of that pull request run, and run every job when no such run exists, the run came from a fork, failed, or its record has expired"
ears_type: "event-driven"
rationale: "The same tree is the same files, so the tests would test what they already passed. On a pull request GitHub tests the pull request merged into main, so after a merge with no other change on main in between main has the tree that was tested; when main moved on, the trees differ and everything runs. The record is an artifact ci-passed-<tree> that the gate keeps 30 days; a fork's run does not count because a fork's author can change its workflow. The artifact, its 30 days and leaving forks out are the model's decision."
trigger: "a commit is pushed to main whose git tree is the tree of a commit on which ci.yml passed on a pull request of this repository"
---
