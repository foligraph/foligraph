---
id: "f9b0f60f-d30e-449e-aafb-81688178fe49"
type: "scenario"
label: "Screens share one visual system"
given: "the Studio's stylesheets, its icon set and its empty-state component"
then: "every colour, radius and shadow it uses is a token defined once in the stylesheet, its icons are line icons of the one set, and the empty panel says why it is empty and offers the next step (\"No change picked\", Go to Changes)"
when: "a screen is drawn, or a panel such as the review request of no change has nothing to show"
---
