---
id: "0f491ba3-4e4a-4cd3-921c-89e9133bf0c6"
type: "requirement"
label: "Atomic publication switch"
action: "make it the active Publication of its prefix by switching the prefix's \"current\" pointer (manifest) to it in one step, so that clients never read a partly uploaded Publication"
ears_type: "event-driven"
rationale: "Clients must see either the old or the new content, never a mix."
trigger: "the CLI has uploaded every file of a new Publication to the static server"
---
