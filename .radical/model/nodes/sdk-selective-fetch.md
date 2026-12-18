---
id: "bb9ff31b-1f9e-404b-8ee7-a3c57fba538d"
type: "requirement"
label: "SDK selective fetch"
action: "fetch a requested variant with 1 request, or read the view's manifest and fetch in parallel only the N fragments the selection needs (at most 1+N requests) from the static server, and assemble the tree on the client"
ears_type: "event-driven"
rationale: "A lightweight client-side SDK replaces the API: the client decides what it downloads."
trigger: "a client application asks the SDK for a view with a selection (a variant, or parts of the tree)"
---
