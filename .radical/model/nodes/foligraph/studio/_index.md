---
id: "61267752-aabe-4f7e-bb35-9d23efd08249"
type: "webapp"
label: "Studio"
technology: "Next.js, React, TypeScript"
---

Browser application for editors, laid out as a workbench: named places at the left edge (Content, Views, Model, Changes) with a list beside them, one document in the middle seen nested, as a path, a map, a gallery or a table, or in two of these side by side, Details on the right as an accordion, Problems and Data in a panel at the bottom, and a status bar. Entries, types and views are edited in Details, kept at once, committed on the Change a moment later and undoable one by one. It shows structure and data, never how a page looks. The screens of the Changes, the Review Request and conflicts stand in the same frame. Reads and writes the working copy through the File System Access API or the Studio helper; uses the core package in the browser. Knows no content type and no field by name.
