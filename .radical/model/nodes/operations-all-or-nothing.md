---
id: "6ab55380-63d0-406e-8758-96a869969153"
type: "need"
label: "Operations all-or-nothing"
kind: "brief"
source: "Hub concern pack: Data consistency"
---

An editor's operation (saving a change, updating it with main, publishing it) changes several files, in git and on the static server. Whatever fails, and however many editors or tabs work on one change at once, it must happen entirely or not at all, the rules that span entries must hold, nothing may be published that was not committed (or a commit be left unpublished), and people must see what they have just done.
