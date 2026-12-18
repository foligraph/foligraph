---
id: "0fadd410-de67-450e-93bc-d6de4611d11a"
type: "requirement"
label: "Missing view or fragment"
action: "return a typed not-found error to the client application instead of a partial tree"
ears_type: "unwanted-behaviour"
rationale: "Without an API the SDK is the only place to report a broken read."
unwanted_condition: "a requested view, variant or fragment is not on the static server"
---
