---
id: "b895fe35-0dd3-432a-a9c9-8bb7f6e57299"
type: "requirement"
label: "Edges in the source meta.json"
action: "keep the edges of a content entry in its own meta.json under \"relations\", apart from its \"fields\": by relation type name, a list of target entry paths, each written as an object {\"to\": path, ...properties} when the edge carries properties of its relation type, and check every edge against its relation type (allowed source and target types, one or many, required, properties)"
ears_type: "ubiquitous"
rationale: "The person asked for the content to be a graph the same way, chose the source's meta.json for the edges (the option said a \"relations\" section apart from the fields) and optional edge properties. The key names \"relations\", \"fields\" and \"to\" are this model's decision (ADR \"Relations as first-class types\")."
---
