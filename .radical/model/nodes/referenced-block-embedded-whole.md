---
id: "5a3aeb35-42f3-403c-833b-ada3f60d1f31"
type: "scenario"
label: "Referenced block embedded whole"
given: "the view \"pages\" with \"referenceChildren\" {\"layout\": 1, \"block\": 8} and the home page showing the block \"newsletter\""
then: "the home page's layout carries its regions without their widgets, the BlockRef carries the block with its Card, RichText and Button, and a reference from the block back to itself is left as {\"$ref\": \"app/blocks/newsletter\"}"
when: "the view is resolved"
---
