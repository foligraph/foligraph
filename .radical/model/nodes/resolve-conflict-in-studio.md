---
id: "6441e7f9-10e8-4f3b-8c3c-c1ed7a51a909"
type: "scenario"
label: "Resolve conflict in Studio"
gherkin: "And after the editor picks a value, the resolution is committed on \"change/spring-campaign\""
given: "the Changes \"spring-campaign\" and \"typo-fix\" both edit the Field \"title\" of \"home\", and \"typo-fix\" was merged first"
then: "the Studio shows the conflict on \"home\" / \"title\" with both values"
when: "the editor opens the Review Request of \"spring-campaign\" in the Studio"
---
