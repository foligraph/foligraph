---
id: "c0c56046-dcce-4f30-896d-9e6105c329e0"
type: "adr"
label: "WebCola lays out the graph"
alternatives: "1. d3-force: no guarantee that names do not cover each other. 2. Cytoscape.js or React Flow: they bring their own drawing and gestures, which the lenses share. 3. WebCola with its D3 adaptor: brings D3 drag and timers for what React and the browser do."
consequences: "WebCola has had no release since 2019 and is kept at one exact version; what calls it is one file, so that it can be replaced. The layout compares every pair of nodes, so a graph draws a limited number of entries, those with the most ties first, and says how many are left out."
context: "The person asked for a typical graph and named WebCola. The other lenses place their nodes with code of the Studio, without a library."
date: "2026-12-16"
decision: "The graph is a sixth lens. WebCola 3.4 (MIT), only its layout class and not its D3 adaptors, places the nodes: each with the room its name takes, no two over each other, separate pieces packed side by side. The Studio draws the nodes as buttons and the lines as SVG, and runs the layout in animation frames. The library is loaded when a graph is first seen."
status: "accepted"
---
