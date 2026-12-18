---
id: "eb06516e-9a92-4457-a5f5-c0d6dadf61ca"
type: "scenario"
label: "Missing view not found"
gherkin: "And it returns no partial tree"
given: "the Publication of main holds no Built View \"pricing\""
then: "the SDK returns a typed not-found error"
when: "the client application asks the SDK for the view \"pricing\""
---
