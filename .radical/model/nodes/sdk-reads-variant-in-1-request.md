---
id: "a050d9a5-8015-4925-b732-c715fe3cbc20"
type: "scenario"
label: "SDK reads variant in 1 request"
given: "the Publication of main holds the Built View \"blog\" with the variant \"list\""
then: "the SDK makes 1 request and returns the list tree"
when: "the client application asks the SDK for the view \"blog\", variant \"list\""
---
