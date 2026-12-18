---
id: "80dbe0e5-1928-411e-9bef-a809243b37ad"
type: "scenario"
label: "Full, summary, list variants"
gherkin: "And each of them is fetched with 1 request"
given: "the View Definition \"blog\" declares the Variant Definitions \"full\", \"summary\" and \"list\""
then: "the Built View \"blog\" has the three files \"full\", \"summary\" and \"list\""
when: "the CLI builds the views"
---
