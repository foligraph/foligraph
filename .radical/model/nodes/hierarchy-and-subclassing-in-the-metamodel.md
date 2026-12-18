---
id: "f2292c87-c946-4099-8cac-1134f3a4c670"
type: "need"
label: "Hierarchy and subclassing in the metamodel"
kind: "stakeholder-note"
---

Translated from Polish: the person's words, and the questions asked of them, are quoted here in English.

"ok the metamodel ... a few corrections ...
section, frame is not independent of the rest ... a hierarchical structure
site->layout->section->section(i.e. a section may nest sections)->widget

and later
subclassing .... i.e. everything inherits from widget .... e.g. game reel ... etc. do you understand?"
"and a casino is a site + additional things dedicated to a casino"
(the person's words, translated from Polish)

Q: "Where in the hierarchy Site → Layout → Section → Widget is the page (e.g. Lobby, Slots, Promotions) to be?" (options: Beside the layout — the page has sections of its own and points to a layout / Inside the layout / The layout is the page)
A: "ok site->page->layout->.....

and of course it is a graph ... i.e. a page may be in several sites ... a layout in several pages"

Then, with a picture of the nested model: "the metamodel makes no sense, can a section be outside the layout?" (the person's words, translated from Polish) It could: "parts" allowed sections in a layout and in a page itself. A layout is shared by many pages, so the sections of one page cannot be listed in it. Proposed: a section is always in a layout. "parts" goes only from a layout to sections and from a section to sections and widgets; what a page puts into the page content of its layout is a relation of its own, "content"; a page with sections whose layout has no page content is an error; the nested model draws the sections of a page in the page content, not beside the layout. A layout for every page was rejected: thirteen nearly equal layouts, where a layout is to be in several pages.

Q: "Shall I rebuild the casino metamodel so, move the sections of 10 pages to the new relation, and save it in the demo too, in the main version and in the change "Ddd"?"
A: "yes" (translated)
