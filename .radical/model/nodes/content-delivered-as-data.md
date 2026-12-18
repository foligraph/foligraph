---
id: "18bc47c0-2d32-4184-bf39-cf840ac55b27"
type: "scenario"
label: "Content delivered as data"
gherkin: "And the CMS renders no HTML or other presentation for it"
given: "a Publication of main holds the Built View \"home\""
then: "it receives the Content Entries of \"home\" as JSON data"
when: "a client application reads the view \"home\" through the SDK"
---
