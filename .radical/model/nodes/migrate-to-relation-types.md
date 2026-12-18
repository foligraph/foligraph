---
id: "ab803516-e321-489a-addd-184816883f5e"
type: "requirement"
label: "Migrate to relation types"
action: "turn each reference field into a relation type (one per field name where the fields agree) and its values into edges in the entries' meta.json, turn the children lists into the pairs of the containment relation type, rewrite the views' \"children\" to its name, and until then report each reference field and children list as a finding naming the command"
ears_type: "event-driven"
rationale: "The option the person chose said the reference fields and the children lists go away by an automatic migration (\"the 'reference' fields and the 'children' list go away (automatic migration)\"). The command name and the view rewrite are this model's decision."
trigger: "a repository still holds reference fields or children lists and the user runs `cms migrate relations`"
---
