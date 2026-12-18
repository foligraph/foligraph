---
id: "816259c0-fad5-47fa-bb30-fc4f38816e0d"
type: "adr"
label: "Arrangement is structure"
alternatives: "Bring \"display\" back whole: it said what is a card or a button, a look. Put the direction on the composition relation: one relation \"parts\" serves pages, columns and headers alike. Guess columns from the name or the number of parts: nothing is guessed."
consequences: "Two values of the former \"display\" (slot, row) are back under names that say only where things stand. A metamodel without them shows parts under each other and the layout as one more part. A default layout that only a description names is not applied: such a page shows its parts without a frame."
context: "The nested boxes showed a layout beside the sections of its page, and columns in no certain direction. The person asked for a nested view close to the page, if the metamodel allows it, and no headful view."
date: "2026-12-16"
decision: "We will let a content type say \"arrange\": \"row\" and \"slot\": true, and nothing more of its look. From a page down the Studio arranges the boxes by them: the layout holds the page's parts at its slot. A page is an entry with one link to an entry that has a slot in it and that it does not hold itself. Above a page the tree map stays."
status: "accepted"
---
