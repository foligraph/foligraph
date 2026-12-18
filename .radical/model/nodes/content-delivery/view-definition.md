---
id: "e0e78ea0-6bc5-44ec-9e79-4df598a47f00"
type: "entity"
label: "View Definition"
kind: "aggregate-root"
---

A view per query, kept as a JSON file in the content repository: a fragment of the content graph. It names the start (an entry or a content type) with rules on it ("where"), the steps from there ("follow": a relation either way or the containment, "deep" or not, each with its own rules, fields and steps), and the variants and fragmenting to build.
