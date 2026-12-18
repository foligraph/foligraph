---
id: "8618873a-0c6a-47b9-a26e-22d565df9b8e"
type: "requirement"
label: "Studio on file system"
action: "let users create, browse and edit content in the Studio, a browser application, directly on the files of a local git working copy, read and written through the browser's File System Access API or through the Studio helper, a small local process the CLI starts (\"<cms> studio\") that does the git operations, the git hosting calls and the asset uploads with the editor's local credentials, with no content API in between"
ears_type: "ubiquitous"
rationale: "There is no API: the files in git are the single source of truth the Studio reads and writes."
---
