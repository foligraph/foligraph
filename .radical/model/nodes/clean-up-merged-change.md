---
id: "efc2e101-3685-499c-9394-4f421e6fc357"
type: "requirement"
label: "Clean up merged change"
action: "delete the change's branch in the git hosting and delete the branch's preview Publication from the static server"
ears_type: "event-driven"
rationale: "After publishing, the branch and its preview have no further use."
trigger: "a change's review request is merged to main"
---
