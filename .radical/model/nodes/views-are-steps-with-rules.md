---
id: "02cdb813-4560-4ba3-b2e2-46081b09661b"
type: "adr"
label: "Views are steps with rules"
alternatives: "A query language as text: more can be said, but it cannot be built by pointing. Rules added to the flat list: they could not say at which step they hold."
consequences: "One walk in the core gives the documents the CLI publishes and the counts the Studio shows, so both agree. The documents keep their shape: relations under their names, children as children. A view in the older format is still built; the Studio turns it into steps on its first edit, and the result can differ where the old depth limit cut it."
context: "A view definition named a root and a flat list of relations followed everywhere to one depth. It could not say which entries to keep, nor follow a relation from one place only."
date: "2026-12-16"
decision: "We will let a view definition hold \"where\" (rules on the start) and \"follow\" (steps). A step names a relation type, its inverse or the containment, may be \"deep\" (followed again from what it reaches), and has its own \"where\", \"fields\" and \"follow\". A rule names a type, a field or a relation, with \"is\" or \"contains\", or neither (filled in), and \"not\" turns it round. An entry a rule leaves out of a deep step gives its place to what it holds that passes. Definitions without \"follow\" and \"where\" are resolved as before."
status: "accepted"
---
