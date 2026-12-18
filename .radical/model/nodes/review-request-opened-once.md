---
id: "0f31ec5a-ff7b-483c-8c5d-0af0d074f394"
type: "scenario"
label: "Review request opened once"
given: "a git hosting that opens a pull request but answers 502, and one that moves a branch but answers 502"
then: "the open pull request of the branch is returned and exactly 1 exists; the ref update is repeated, the commit is made once and the branch is 1 commit ahead"
when: "the change is submitted for review, and a commit is made on the change"
---
