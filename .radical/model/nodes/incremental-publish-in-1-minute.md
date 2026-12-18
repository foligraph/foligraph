---
id: "d8282ea1-e522-4697-84bc-5ebf1a41b89d"
type: "scenario"
label: "Incremental publish in 1 minute"
gherkin: |
  And the other Built Views of the earlier Publication are reused
  And the Publication is on the static server at most 1 minute after the merge
given: "main holds 10,000 Content Entries with an earlier Publication, and a Change edits only \"home/about/team\""
then: "only the Built Views whose projection includes \"home/about/team\" are rebuilt and uploaded"
when: "the Change is merged to main"
---
