---
id: "765e9a76-489a-4c17-8bb4-ef52148cceb6"
type: "scenario"
label: "Branch deleted after merge"
gherkin: "And the preview Publication under \"preview/spring-campaign/\" is deleted from the static server"
given: "the approved Change \"spring-campaign\" with a preview Publication under \"preview/spring-campaign/\""
then: "the branch \"change/spring-campaign\" is deleted"
when: "its Review Request is merged to main"
---
