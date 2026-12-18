---
id: "893763fa-5bf4-4f60-b098-205f4cef93ed"
type: "scenario"
label: "Merge publishes views"
gherkin: "And a new Publication of main is on the static server"
given: "an approved Review Request of \"spring-campaign\" with a passing Check Run"
then: "the CI pipeline runs the CLI, which builds the views of main"
when: "it is merged to main"
---
