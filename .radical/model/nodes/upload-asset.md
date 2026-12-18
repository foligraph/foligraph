---
id: "663fe7aa-a8f9-4ce0-b834-30826cf1b029"
type: "requirement"
label: "Upload asset"
action: "send the file straight from the Studio to the external object storage with the editor's local cloud credentials (e.g. an AWS profile), under a key made from the hash of its content, and write that key as a reference into the content files on the branch of the editor's change"
ears_type: "event-driven"
rationale: "Refines external asset storage for the editing flow."
trigger: "an editor uploads a binary asset in the Studio"
---
