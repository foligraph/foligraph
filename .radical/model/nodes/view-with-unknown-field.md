---
id: "50befe6a-c46b-4c37-9aba-ebe7199c844c"
type: "scenario"
label: "View with unknown field"
given: "the View Definition \"home\" names the Field \"subtitle\", which the Content Type \"Page\" does not have"
then: "the Check Run fails naming the view \"home\" and the Field \"subtitle\""
when: "the CLI checks run"
---
