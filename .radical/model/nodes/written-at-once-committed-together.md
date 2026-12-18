---
id: "3d35b987-4d9b-4f2f-87c7-400ac019669a"
type: "adr"
label: "Written at once, committed together"
alternatives: "A commit per edit: too many commits and pushes. A Save button for everything: the person asked for fewer forms and approved a mockup without it."
consequences: "There is nothing to lose by closing the window but the last seconds before a commit, and the files are written even then. History has one commit per burst of edits rather than per keystroke."
context: "Links were committed at once, values waited for Save, and types waited in a draft of their own."
date: "2026-12-16"
decision: "We will write every edit to the working copy when it is made and commit the edits made within a few seconds of one another as one commit that names them. Undo writes back the files as they were before the edit. An edit of a type that leaves entries not matching it changes those entries in the same edit, after asking where a value would be lost."
status: "accepted"
---
