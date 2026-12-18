---
id: "3ce0bc11-a91b-4ec5-99b6-c556f872beb2"
type: "scenario"
label: "Whole tree in one view"
gherkin: "And \"post-1\" embeds the Content Entry \"authors/jane\" instead of a reference"
given: "the Content Entry \"home\" with the children \"about\" and \"blog\", \"blog\" with the child \"post-1\" whose \"author\" refers to \"authors/jane\", and the View Definition \"home\" following \"children\" 2 levels deep and \"author\""
then: "the Built View \"home\" holds \"home\", \"about\", \"blog\" and \"post-1\" in one tree"
when: "the CLI builds the views"
---
