---
id: "edd1df0b-1307-4a1b-86db-0147123b97eb"
type: "scenario"
label: "Metamodel read from JSON"
given: "the Metamodel JSON files of the repository define the Content Type \"Article\" with the Fields \"title\" and \"teaser\" (the body of an entry is its index.md, never a field)"
then: "the Studio offers the Content Type \"Article\" with the Fields \"title\" and \"teaser\", and reports no problem"
when: "the Studio opens the working copy"
---
