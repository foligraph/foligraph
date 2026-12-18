---
id: "e3fb466a-4b47-4b33-8d1a-85255742bd55"
type: "requirement"
label: "No whole inside itself"
action: "report an error that names the entries or types of the circle"
ears_type: "unwanted-behaviour"
rationale: "Sections nest, and parts are shared: without the check a page could never be drawn or published to its end."
unwanted_condition: "an entry is a part of itself through its parts, or a content type extends itself through its parents"
---
