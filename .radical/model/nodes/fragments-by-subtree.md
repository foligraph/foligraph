---
id: "e31bf025-cb15-44d3-a47d-a3d6640b0629"
type: "scenario"
label: "Fragments by subtree"
gherkin: "And its View Manifest lists every Fragment with its path and its place in the tree"
given: "the View Definition \"home\" fragmented by subtree"
then: "the Built View \"home\" is stored as one Fragment per child subtree (\"about\", \"blog\")"
when: "the CLI builds the views"
---
