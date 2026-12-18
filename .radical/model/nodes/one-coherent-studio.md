---
id: "bf3e9ddb-1e78-4755-9192-3ca4ca4a1ffc"
type: "need"
label: "One coherent Studio"
kind: "stakeholder-note"
---

Translated from Polish: the person's words, and the questions asked of them, are quoted here in English.

"do a review of everything, now the same things are done from the right menu and sometimes in other places, remember the premise
1. graph based content, the metamodel is a graph too
2. view - a fragment of the graph - filtered by rules
3. the ui must be super"

"at this moment
1. it is not a coherent system, the studio looks poor
2. too many forms
3. there is no easy way to make a view
4. content cannot be previewed in different ways"
(the person's words, translated from Polish)

A clickable mockup was shown: one screen with a choice of what is seen (everything, or a view made of steps and rules) and how it is seen (Path, Map, Page, Gallery, Table, Data); the model in the same workspace; no right panel, no forms, no Save button, every change undoable.

Q: "Are we going in this direction, or should something in the mockup change before I start rebuilding the Studio?"
A: "ok implement it"

After it was built: "is anything hardcoded ... where is the page view taken from?" The answer named what the Studio guessed from field names (the title, the text of a button, hidden fields, the colours, a phone) and how the page was drawn from "display".

Q: "Shall I add roles of fields to the metamodel, remove this guessing from the Studio and fill in the roles in the three examples?"
A: "yes ... I do not want a headful view in a headless cms"
Then: "replace this look ... with a hierarchical view with nestings"
Then: "such a hierarchical nested tree map?"

Then: "is there a chance for the nested view to be close to the view of a page ???? provided that the metamodel is right?" The answer: yes, when the metamodel says two things, where in a layout the content of the page goes and whether parts stand under each other or side by side. From a page down the boxes then stand as on the page; above a page the tree map stays. No colours, fonts, proportions or phone version. The two marks bring back a part of "display" (slot, row): where things stand, not what they look like.

Q: "Shall I add these two marks to the metamodel (the place for the content of the page and the direction of the parts), fill them in in the casino and app-demo examples, and rework Nested so that from a page down it has the arrangement of the page?"
A: "yes" (translated)

Then: "the path view should show only what is chosen and not everything" The path view was taken out on 2026-12-17. (no requirement)

Then: "in the path show what the relation is" The path view was taken out on 2026-12-17. (no requirement)

Then: "what does the relation 'pages' mean? .... I want to have fitting names of relations ... e.g. contains"
