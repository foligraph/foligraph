---
id: "fd8276ba-2868-49b1-b845-f67f0733c349"
type: "requirement"
label: "Outage refused cleanly"
action: "refuse the action as temporary (HelperError 503 \"hosting-unavailable\", \"GitHub is not answering: try again in a moment\", with Retry-After: the hosting's, else 10 seconds), leave the branch and review request in the git hosting as they were, and keep the editor's edits in the working copy to be committed again"
ears_type: "unwanted-behaviour"
rationale: "A clear refusal in bounded time beats a spinner and a half-done action, and an editor must never lose an edit to someone else's outage; Retry-After tells the Studio when to come back (RFC 9110 15.6.4, 10.2.3). The model's decision (ADR \"Outside outages fail fast\"): status 503 with the code \"hosting-unavailable\", the deadline of 30,000 ms, and 10 seconds when the hosting names no Retry-After."
unwanted_condition: "the git hosting does not answer, or answers only with transient failures, until the call's deadline of 30,000 ms or a Retry-After that asks for longer"
---
