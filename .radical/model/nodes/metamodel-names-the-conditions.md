---
id: "d20d01fa-ab9f-4303-985f-a5c3bb116ad2"
type: "adr"
label: "Metamodel names the conditions"
alternatives: "Known names (device, showFrom): works for one example only. A fixed set of conditions built into the format: the CMS would decide how a site targets its players."
consequences: "Any metamodel gets the labels by marking its own fields and relations, and one without conditions looks as before. A condition that nobody marked is not shown."
context: "The Studio has to say who sees a section and when, and must not know the names shownTo or showFrom of one example."
date: "2026-12-16"
decision: "A field or a relation type may carry \"condition\": true: its value limits who sees the entry, or when. The Studio says it on the entry in words: the titles of the targets, the option, the field's label before a date. Publication ignores it: the site applies the conditions itself."
status: "accepted"
---
