---
id: "1a98f434-78c9-44e2-bc61-d636089652de"
type: "scenario"
label: "Discard a change"
gherkin: "And the preview Publication under \"preview/spring-campaign/\" is deleted from the static server"
given: "the Change \"spring-campaign\" in review, with an open Review Request and a preview Publication under \"preview/spring-campaign/\""
then: "the Review Request is closed and the branch \"change/spring-campaign\" is deleted"
when: "the editor discards the Change in the Studio"
---
