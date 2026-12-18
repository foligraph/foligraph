---
id: "18fb29e4-7c2f-416a-b9e3-4ecb42654940"
type: "requirement"
label: "Calls time out"
action: "give every attempt of a call to the git hosting a timeout of 10,000 ms and the whole call, retries included, a deadline of 30,000 ms, give every request of the SDK to the static server a timeout of 10,000 ms and every S3 request one of 30,000 ms, and make no such call without them"
ears_type: "ubiquitous"
rationale: "A call without a timeout turns the other side's outage into ours: the Studio spins and the editor waits without end (AWS Builders' Library, Timeouts, retries and backoff with jitter). The numbers are the model's decision (ADR \"Outside outages fail fast\"): 10,000 ms lets GitHub send a tree of 10,000 entries, 30,000 ms bounds what an editor waits for one action."
---
