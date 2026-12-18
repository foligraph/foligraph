---
id: "0f267975-f7d6-4522-989f-b80e9e6211f9"
type: "scenario"
label: "Push denied by git hosting"
gherkin: "And the Studio shows the git hosting's error"
given: "a user without write access to the content repository in the git hosting"
then: "the git hosting rejects the push"
when: "they submit the Change \"spring-campaign\" from the Studio"
---
