---
id: "96394e0a-14b3-487f-a49d-f5764a17ede3"
type: "requirement"
label: "Move and reorder entries"
action: "write the new order, or move the entry's folder and rewrite every reference to it and to its descendants, if the metamodel allows it there"
ears_type: "event-driven"
rationale: "Moving a widget must not break the links to it (rewriting the references is decided in implementation; without it the check would report broken links)."
trigger: "the person puts what an entry holds in another order, or keeps an entry in another folder"
---
