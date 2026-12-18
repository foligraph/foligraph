---
id: "d57035c4-993d-4789-9ec0-6a345fd1dcbc"
type: "need"
label: "Entry of a kind"
kind: "stakeholder-note"
---

"I cannot make a topmenuitem" (the person's words, translated from Polish)

Said with a picture of the model: TopMenuItem is a kind of MenuItem, and TopMenu and BottomMenu are kinds of Menu, a kind of Widget. The list of new entries had only the first type of each family, and the details of a shelf left out the kinds without entries.

"I want the + to show only the objects that are possible on the chosen level ..." (the person's words, translated from Polish)

Said of the list that then had every type at every place.

Decided in implementation: the level is the chosen entry where it can have parts, else the nearest one it stands in that can, else its shelf. The other types are one step away, under "Something else…", so that nothing is out of reach.
