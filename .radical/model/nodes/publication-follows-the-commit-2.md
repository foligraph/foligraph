---
id: "e5658938-cf8f-4cd1-b73f-286911917b61"
type: "requirement"
label: "Publication follows the commit"
action: "build the Publication from that commit only, refusing a working copy with uncommitted changes and a --commit other than the checked-out one, store every object and the Publication's record before switching current.json in one write, and leave the previous Publication active when anything fails, so that the same run can be repeated"
ears_type: "event-driven"
rationale: "Readers must see a whole Publication of what was committed, reviewed and checked, or the previous one: never a mix, never uncommitted edits (the transactional outbox's guarantee, with the commit as the transaction and the pointer as the event). How is the model's decision (ADR \"Publication follows the commit\")."
trigger: "a commit reaches main, or a change branch with live preview, and `foligraph publish` runs"
---
