---
id: "4b0934e3-7406-4c91-a9c0-908638a78b54"
type: "requirement"
label: "Merged by squash only"
action: "merge it by squash only, as one commit whose subject is the pull request's title, and refuse the merge while that title is not a Conventional Commit (a type of feat, fix, perf, deps, revert, docs, chore, ci, build, test, refactor or style, an optional scope and !, then a description), checked by the required check pr title on opening, every push and every edit of the title"
ears_type: "event-driven"
rationale: "One commit per pull request keeps on main the tree the pull request run tested, so the push to main can skip the tests (requirement A passed tree not tested again). The squash commit's subject is what release-please reads for the version and the notes (ADR Release notes generated from Conventional Commits), so it is checked before the merge. The title as subject, the list of types and the separate check pr title are the model's decision."
trigger: "a pull request is merged into main"
---
