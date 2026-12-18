---
id: "04fabb79-3ca6-4f27-9faf-c1845f6ab928"
type: "requirement"
label: "Files of a change by version"
action: "answer with the configuration, metamodel, views and content of the published version the change began from, or of the change itself, read from git without touching the working copy, and with the names of the other files that differ"
ears_type: "event-driven"
rationale: "The Studio knows only the files that are checked out."
trigger: "the Studio asks for a change"
---
