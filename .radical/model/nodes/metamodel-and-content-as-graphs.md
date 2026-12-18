---
id: "c74b7183-7302-4e41-a3c0-45e7aa056d13"
type: "need"
label: "Metamodel and content as graphs"
kind: "stakeholder-note"
---

Translated from Polish: the person's words, and the questions asked of them, are quoted here in English.

"I would like the metamodel to be a graph ... with real relations"
"and the model [the content] the same"
(the person's words, translated from Polish)

Said after the metamodel diagram drew reference fields and allowed children as arrows: today a relation is a field of type "reference" holding paths, and containment is folders plus a type's "children" list.

Q: "Metamodel as a graph: relation types are separate things (name, from which types, to which types, cardinality, inverse name). How are they to be stored in the repo?" (options: "Separate relation files" — model/relations/<name>.json beside model/types/; a type has only fields with values; relations (containment included) are relation types; the 'reference' fields and the 'children' list go away (automatic migration) / "Relations in the type file")
A: "Separate relation files"

Q: "Content as a graph: where are the edges (instances of relations) between entries to be stored?" (options: "In the source's meta.json" — an entry has a section 'relations' apart from the fields: { author: ["data/authors/jane"] } / "Separate edge files" — content/_relations/<relation>/<id>.json)
A: "In the source's meta.json"

Q: "And the folder tree (containment: page → sections → widgets)?" (options: "Folders as the relation 'contains'" — the folder structure stays in git (paths, order), but in the metamodel and on the diagram it is an ordinary relation 'contains' with cardinality and order, beside the other relations / "A flat graph, without a tree")
A: "Folders as the relation 'contains'"

Q: "Are edges to have properties of their own (e.g. role, order, label)?" (options: "Yes, optional" — a relation type can define the fields of an edge (like the fields of a type); an edge without them is just the path of its target / "No, only order")
A: "Yes, optional"
