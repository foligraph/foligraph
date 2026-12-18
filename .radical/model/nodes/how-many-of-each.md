---
id: "f6f003f6-db40-4be8-965e-d77dd5233995"
type: "need"
label: "How many of each"
kind: "stakeholder-note"
---

"I attached 2 layouts to one page ... cardinality is missing" (the person's words, translated from Polish)

Found: the window of a relation had a switch "More than one", but Page to Section and Page to Layout were one relation type, so it changed both; Holds had no number at all.

Decided in implementation: four choices, written as in UML (0..1, 1, 0..*, 1..*) on each line. A relation type counts all its targets together, so a pair with another number gets a relation type of its own with the same label, and its edges and the views that follow them go along. A model has one containment, so there each pair says its number. Entries that already have too many are kept and reported, for the person to choose which to take out.
