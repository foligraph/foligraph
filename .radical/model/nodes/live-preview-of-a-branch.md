---
id: "2b8290d6-e938-44bf-b00c-ee182b718fb6"
type: "scenario"
label: "Live preview of a branch"
gherkin: "And a client application with the SDK pointed at that prefix reads the Change's data, not main's"
given: "live preview is enabled and the Change \"spring-campaign\" has an open Review Request"
then: "the CLI publishes the views of that branch under the preview prefix \"preview/spring-campaign/\""
when: "a commit is pushed to \"change/spring-campaign\""
---
