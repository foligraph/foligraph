---
id: "8613f654-372f-4710-b7b8-eeab81c4f261"
type: "adr"
label: "A change is one graph"
alternatives: "1. Two drawings side by side: the person has to find the differences. 2. A list of differences by file, as in git: that is what the person wanted to get away from. 3. Comparing with main as it is now: later edits of others would look removed."
consequences: "No lens has a second way to draw, and a new lens shows changes with a few lines. What others published meanwhile is not shown as taken back. Nothing is edited on that graph, as it is no version that exists. The helper has one more read-only route."
context: "A change has to be seen in every way a document is: nested, path, map, graph, gallery, table, for content and for the model. Each of these reads one graph. Changes are also made on main while a change goes on."
date: "2026-12-16"
decision: "The two versions are made into one graph that holds what either of them holds, with a mark for each node and each link: added, changed or removed. All lenses draw that graph as they draw any other and only add the marks. The version a change is compared with is the one it left main at (git's merge base), not main as it is now. For the change that is checked out the other side is the working copy, so the drawing follows the edits; any other change is read from git's objects. An entry kept under another path counts as the same one when its type and nearly all it says are the same."
status: "accepted"
---
