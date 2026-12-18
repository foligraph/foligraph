---
id: "fb100b56-34c1-47aa-9736-b15a1e7a114d"
type: "scenario"
label: "Relation types checked"
given: "a metamodel with relation type files in model/relations"
then: "each is reported as an error naming the relation type"
when: "the check runs on a second containment, a duplicate inverse name, an unknown type in a pair or a relation named \"children\""
---
