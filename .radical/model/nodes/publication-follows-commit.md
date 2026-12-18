---
id: "92b8488a-9369-4d49-abce-71aaea3c3d6d"
type: "scenario"
label: "Publication follows commit"
given: "a git working copy of the acme fixture published once, then an uncommitted edit of content/home/meta.json, and a store whose second upload fails"
then: "it is refused twice and current.json keeps the first Publication; after the commit it publishes that commit; with the failing upload current.json stays at the previous Publication and the next run switches it"
when: "foligraph publish runs before the commit, with --commit naming the first commit, after the commit, and with the failing store"
---
