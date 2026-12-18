---
id: "4b13c027-d70b-4936-96ec-daabf1aa3283"
type: "need"
label: "Composable web app demo"
kind: "stakeholder-note"
source: "User, 2026-12-10"
---

As the demo metamodel I want a structure that makes it possible to compose a web application ... i.e. a dynamic layout, sections inside it, widgets inside them; widgets can nest ... in general the point is that the whole application can be composed.

Q: How is the order of sections and widgets kept, since folders are sorted by name?
A: (decided in implementation) an optional "order" number in meta.json, beside type and fields; children sort by order, then by name.
Q: How does a page get its layout's and a reusable block's widgets, since a reference embeds only fields?
A: (decided in implementation) a view may embed the subtree of a referenced entry, as deep as its "referenceChildren" says.
