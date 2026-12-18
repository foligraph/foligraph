---
id: "0892caaa-ab58-4754-ae30-e6770b14559c"
type: "requirement"
label: "Tarballs hold only what we ship"
action: "pack every published @foligraph package with only its package.json, README.md, CHANGELOG.md and the folders dist and schemas, with no script that runs when it is installed, and with every command it declares inside the tarball"
ears_type: "ubiquitous"
rationale: "Files that are not shipped need no review and cannot leak, and an install script runs on every user's machine (npm Docs: package.json files; OWASP npm security cheat sheet). The list of files and folders is the model's decision (ADR Signed provenance verified on publish)."
---
