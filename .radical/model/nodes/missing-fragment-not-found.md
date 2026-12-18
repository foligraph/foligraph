---
id: "8971fd82-167b-4a7d-9774-7c899b41ba58"
type: "scenario"
label: "Missing fragment not found"
gherkin: "And it returns no partial tree"
given: "the View Manifest of \"home\" lists the Fragment \"blog\" but the static server answers 404 for it"
then: "the SDK returns a typed not-found error naming the Fragment \"blog\""
when: "the client application asks the SDK for the subtree \"blog\""
---
