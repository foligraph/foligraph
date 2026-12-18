---
id: "68b6acc5-8136-4713-a28b-c1aa3eb4173c"
type: "requirement"
label: "Transient failures retried"
action: "retry it at most 3 times when it is safe to repeat, waiting a random time below a backoff that starts at 250 ms (the SDK: 200 ms) and doubles at each retry, and at least as long as a Retry-After header asks; for the git hosting, start no retry that could not end within the call's deadline of 30,000 ms; and never retry any other 4xx answer"
ears_type: "unwanted-behaviour"
rationale: "Most failures are brief, so a retry often succeeds; full jitter keeps every tab and CI run from retrying at the same moment, and a 4xx other than 408 and 429 will fail the same way again (AWS Builders' Library, Exponential backoff and jitter; RFC 9110 10.2.3, 15.5.9, 15.6). The model's decision (ADR \"Outside outages fail fast\"): the transient answers 408, 429, 500, 502, 503 and 504, at most 3 retries, a backoff from 250 ms (the SDK: 200 ms), and the deadline of 30,000 ms."
unwanted_condition: "a call to the git hosting or a request of the SDK times out, has its connection refused or reset, or is answered 408, 429, 500, 502, 503 or 504"
---
