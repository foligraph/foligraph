---
id: "14880f3d-a332-4fe0-a4ec-27b386f095a8"
type: "scenario"
label: "Old format migrated"
given: "a repository with reference fields and children lists"
then: "it writes one relation type per reference field name, the containment contains, the edges into meta.json and views following contains; the check passes and a second run does nothing"
when: "cms migrate relations runs"
---
