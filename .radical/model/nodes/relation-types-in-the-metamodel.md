---
id: "30784981-3c7f-4bfd-be5c-42eed7638a00"
type: "requirement"
label: "Relation types in the metamodel"
action: "keep each relation type of the metamodel in its own file model/relations/<name>.json, holding its name, the pairs of content types it may join (from types to types, a type, @group or any), whether a source entry has one or many targets, whether one is required, the name it is read by from the target (inverse) and the properties an edge of it may carry, while content types hold only value fields"
ears_type: "ubiquitous"
rationale: "The person asked for the metamodel to be a graph with real relations and chose separate relation files."
---
