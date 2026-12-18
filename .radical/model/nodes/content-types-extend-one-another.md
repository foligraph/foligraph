---
id: "4c46cf82-62c4-48fc-b0db-ed8b404fbbb4"
type: "adr"
label: "Content types extend one another"
alternatives: "Groups with shared fields: no hierarchy, and a casino could not be a site. Several parents: more than was asked for, and fields could clash. Copying the parents' fields into each file: they would drift apart."
consequences: "A field shared by all widgets is written once; a new widget is allowed in every section without touching a relation. Code that reads a type's fields must ask for them with its parents' (fieldsOf), not read the file's list. A change to Widget changes every widget."
context: "Every widget has the same fields (a title, the screens and dates it shows on) and the same relations (who sees it). Until now each type repeated the fields, and a group (\"@sections\") joined the types in the relations. The person asked for subclassing."
date: "2026-12-16"
decision: "We will let a content type name one parent (\"extends\") and be marked \"abstract\" (no entries of its own). The files keep only a type's own fields; its parents' fields come first when they are read. A type named in a relation's pair, or as the root of a view, stands for itself and everything that extends it. A type may not define a field of its parents again."
status: "accepted"
---
