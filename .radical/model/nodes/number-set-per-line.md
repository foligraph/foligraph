---
id: "11e66aec-4fa9-4e8b-8e46-b482a64878df"
type: "requirement"
label: "Number set per line"
action: "apply the number to these two content types only, move their edges and the steps of the views along where they get a relation type of their own, and show the number on the line as 0..1, 1, 0..* or 1..*"
ears_type: "event-driven"
rationale: "A page has one layout and many sections: one number for both says neither. The four choices and their signs 0..1, 1, 0..* and 1..* are the model's decision, after UML; the person asked for cardinality. That the number holds for the two content types of the line only is the model's decision too."
trigger: "a person chooses on a line between two content types how many targets one source may have (at most one, exactly one, any number, one or more)"
---
