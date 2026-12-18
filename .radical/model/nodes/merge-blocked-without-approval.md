---
id: "fdf71941-b715-4b3f-a8fc-e6d27da28573"
type: "scenario"
label: "Merge blocked without approval"
gherkin: "And the Studio shows that the approval of \"editor-in-chief\" is missing"
given: "the Review Request of \"spring-campaign\" with a passing Check Run but no approval from the required reviewer \"editor-in-chief\""
then: "the git hosting refuses the merge"
when: "the editor tries to merge it"
---
