---
id: "8cb325bb-b54a-4261-a3b4-9c2cd4331758"
type: "adr"
label: "Own arrow router"
alternatives: "ELK (elkjs): lays out and routes, but adds over 1 MB of JavaScript to the Studio for a drawing of some ten zones. Curves from the canvas library: what was there, through the boxes."
consequences: "No new dependency and tests without a browser; the router is code of ours to keep. It is sized for tens of zones, not for hundreds."
context: "The map joins zones of any size and number with lines that must go around the zones between them and carry readable names. The canvas library draws a line from its two ends only and knows no other boxes."
date: "2026-12-16"
decision: "The Studio places the zones and routes the lines itself, in pure functions: zones in columns in the direction of their relations, lines as the shortest right-angled paths between them (A* with a price on bends, on crossings and on running along another line), each name on a free stretch of its line."
status: "superseded"
---
