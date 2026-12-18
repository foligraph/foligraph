---
id: "3a1d7982-3017-4c28-bbc3-4d1144ee2c7f"
type: "requirement"
label: "Reopen closed change"
action: "let the editor reopen the review request, which returns the change to review"
ears_type: "state-driven"
precondition: "a change's review request is closed without a merge and the change's branch still exists"
rationale: "A review request closed in the git hosting by mistake can be resumed; a discarded change cannot, because its branch is gone."
---
