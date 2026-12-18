---
id: "d5702c9e-cb99-4006-8def-aa0ebea71254"
type: "scenario"
label: "Untyped PR title refused"
given: "pull request titles such as \"fix(cli): publish only changed views\", \"feat(sdk)!: drop the v1 reader\", \"Add CodeQL static analysis\", \"feature: views\" and \"fix:\""
then: "it passes the Conventional Commits and refuses a title without a type, with a type not in the list, or without a description, naming the types"
when: "the check pr title reads each"
---
