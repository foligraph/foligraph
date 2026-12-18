---
id: "05fedad0-f6b3-4d28-8da0-b930586a7ebc"
type: "requirement"
label: "Changing calls not repeated"
action: "repeat a call that changes something in the git hosting only when repeating it changes nothing more (a git blob, tree or commit no branch points at yet, a ref update to the same commit, the state of a review request), and, when the answer to opening a review request is lost or the hosting says it exists already, return the open review request of the branch instead of opening another"
ears_type: "ubiquitous"
rationale: "A lost answer does not say whether the hosting acted; GitHub and GitLab take no Idempotency-Key, so each changing call is made safe to repeat or not repeated, and the open review request of a branch is its idempotency key (AWS Builders' Library, Making retries safe with idempotent APIs). Which calls are repeated is the model's decision (ADR \"Outside outages fail fast\")."
---
