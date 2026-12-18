---
id: "c031ddd0-b2ff-4bea-8821-9e01f157438e"
type: "scenario"
label: "Concurrent edits"
given: "two writers on one change branch from the same tip: another clone that pushed first, or a branch moved in GitHub or GitLab behind the Studio"
then: "the second write is refused with 409 \"push-failed\", the branch keeps the first writer's commit, and the editor's commit or edits stay in the working copy"
when: "the editor pushes, or commits in browser mode"
---
