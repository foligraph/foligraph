---
id: "8feaf6e0-917f-4c53-8973-b42925a44113"
type: "adr"
label: "Into the layout's place"
alternatives: "A layout for every page: no guess, but thirteen nearly equal layouts in the casino, where a layout is to be in several pages. Put the sections of each page into the shared layout with a condition on the page: every page would show in the one layout. Leave \"parts\" at the page and change only the drawing: the metamodel would still allow what makes no sense."
consequences: "The sections of a page are read under \"content\" and no longer under \"parts\" in the published views: an application that reads them has to follow the new name. A metamodel without \"into\" works as before, by the slot alone."
context: "The metamodel let \"parts\" start at a page and at a layout alike, so it allowed a section outside the layout. Where the sections of a page stand was only guessed from a slot in the entry it points at. The person found this senseless."
date: "2026-12-16"
decision: "We will let a composition name the relation of the same source whose target has the place for its targets: \"into\": \"layout\". The check asks for that place, and the nested model and content draw the targets there."
status: "accepted"
---
