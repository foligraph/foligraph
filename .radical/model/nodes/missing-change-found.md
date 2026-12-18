---
id: "49139a00-4f96-417b-8829-c59d4915fd12"
type: "scenario"
label: "Missing change found"
given: "the commits feat(core): views by tag (#12), fix: a broken link (#13), perf: faster planning and chore: tidy up; and a repository tagged core-v0.1.0 and core-v0.2.0 with fix(core): a broken link (#3) between them"
then: "perf: faster planning is named as missing, and core-v0.2.0 fails naming the fix commit by its short SHA, until the notes name it"
when: "the notes name #12 and #13 only, and the CHANGELOG.md of 0.2.0 names views by tag (#2) only"
---
