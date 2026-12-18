---
id: "c2a0431c-bacc-45c2-b395-6c29b4b1f867"
type: "scenario"
label: "Fragments by depth and fields"
gherkin: "And the View Manifest says which depth and which field group each Fragment holds"
given: "the View Definition \"blog\" fragmented by depth and by the field groups \"teaser\" (title, summary) and \"body\""
then: "the Built View \"blog\" has one Fragment per depth level and per field group"
when: "the CLI builds the views"
---
