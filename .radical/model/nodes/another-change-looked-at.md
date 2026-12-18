---
id: "67eab9b9-9b9e-4e61-9f89-88adbb10a126"
type: "scenario"
label: "Another change looked at"
given: "a working copy on one change with an edit that is not committed, and another change, while main has gone on since both began"
then: "it gets both as they are in git, without what main got later, the names of the other files that differ, and the working copy stays on its change with its edit"
when: "the Studio asks for the files of the other change and of the version it began from"
---
