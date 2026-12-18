---
id: "96ee8b30-b3b1-465c-af11-b15914b75f48"
type: "need"
label: "Reads fast without serving wrong data"
kind: "brief"
source: "Hub concern pack: Caching"
---

Applications read the published views again and again from a static server (S3 or a folder, usually behind a CDN), and the Studio reads the working copy through the helper. Reads have to stay fast under load, yet a reader must not see a Publication older than a stated bound, nor a mix of two Publications, no edit may be decided on a stale copy of a file, and no answer meant for one editor may be kept for another.
