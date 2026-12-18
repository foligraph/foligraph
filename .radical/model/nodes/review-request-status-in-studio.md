---
id: "56962ad8-1909-44f1-9986-110cb582d4db"
type: "scenario"
label: "Review Request status in Studio"
gherkin: "And the editor fixes the entry and updates the Change without git tools"
given: "the Review Request of \"spring-campaign\" with 1 approval, 1 comment and a failed Check Run"
then: "the Studio shows the approval, the comment and the failed check with the entry and field it concerns"
when: "a non-technical editor opens the Change in the Studio"
---
