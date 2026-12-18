---
id: "5ddc7917-c580-466e-b90e-846fa9759023"
type: "requirement"
label: "Discard a change"
action: "close the change's review request, delete its branch in the git hosting and delete the branch's preview Publication from the static server"
ears_type: "event-driven"
rationale: "Changes that will not be published are cleaned up instead of piling up as branches and previews."
trigger: "an editor discards a change"
---
