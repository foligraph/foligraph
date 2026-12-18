---
id: "b97a77df-2c28-4087-9593-2601abf132cf"
type: "adr"
label: "Relations as first-class types"
consequences: "Diagram arrows are relation types, edited as such (name, ends, cardinality, inverse, properties). Views follow relations by name, inverse names included, and embed them under a node's \"relations\" rather than its fields. One relation file can serve several types (\"page\" from Button and MenuItem). Edges stay with their source entry, so a review shows them in one diff; following a relation backwards needs an index built on read. The repository format changes: older repositories must be migrated once."
context: "A relation was a field of type \"reference\" inside a content type (its value a path among the entry's fields), and containment was the folder tree plus each type's \"children\" list. The person asked for the metamodel and the content to be graphs with real relations, and chose separate relation files, edges in the source's meta.json, folders as the relation \"contains\", and optional edge properties."
date: "2026-12-10"
decision: "Relation types are their own files, model/relations/<name>.json: a name, the pairs of content types it may join (from → to, types, @groups or *), one or many targets, required, an inverse name and optional edge properties (fields). Content types keep only value fields. An entry's edges are kept in its own meta.json under \"relations\" (by relation name, a list of target paths, or {to, ...props} when the edge has properties), apart from its \"fields\". Containment stays the folder tree, described by the one relation type of kind \"containment\" (\"contains\"), whose pairs replace the types' \"children\" lists. Existing repositories are converted by `cms migrate relations`; reference fields and children lists are reported until converted."
status: "accepted"
---

Context: a relation was a field of type "reference" inside a content type (its value a path in the entry's fields), and containment was the folder tree plus each type's "children" list. The person asked for the metamodel and the content to be graphs "with real relations".
