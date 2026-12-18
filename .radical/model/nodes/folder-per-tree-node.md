---
id: "0a260f1d-3920-4949-9c60-5b90a597ee4e"
type: "requirement"
label: "Folder per tree node"
action: "store each content entry as a folder holding index.md (its Markdown body) and meta.json (its metadata fields, its edges under \"relations\" and asset references), the folder hierarchy mirroring the content tree and the subfolders being the entry's children (the containment relation)"
ears_type: "ubiquitous"
rationale: "Plain folders, Markdown and JSON keep content readable and diffable in git. The \"relations\" key for edges is the model's decision following the answer \"In the source's meta.json\" (need \"Metamodel and content as graphs\")."
---
