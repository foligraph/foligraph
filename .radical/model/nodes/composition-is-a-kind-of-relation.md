---
id: "57117d92-3e5a-42ef-85a3-739f978bc61b"
type: "adr"
label: "Composition is a kind of relation"
alternatives: "Folders with symbolic links: git keeps them, but two paths would name one entry. A reference entry in the folder for each use (as app-demo's BlockRef): one more entry and type for each use."
consequences: "A header, a layout or a page is kept once and used in many places; taking a part out of a page removes an edge and keeps the entry. A metamodel that composes pages by folders, such as app-demo, works as before. A new widget made on a page is filed in the folder of widgets, not under the page."
context: "What a page is made of was said by folders, so a part had one place. The person wants a graph: a page in several sites, a layout in several pages."
date: "2026-12-16"
decision: "We will add the relation kind \"composition\": the target is a part of the source, in the order of the edges, and may be a part of other entries too. A circle of parts is an error. The folders stay for filing, and for parts that belong to one entry only (the items of a menu). A view that follows a composition gives its parts with their body. The Studio draws a page by following these edges as well as the folders."
status: "accepted"
---
