---
id: "638a02e7-f551-4328-9e30-a9c9f7606d39"
type: "fitness-fn"
label: "Slow calls cut off"
cadence: "triggered"
characteristic: "reliability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

A test points HostingApi with its production settings at a hosting that never answers, under fake timers: each attempt is aborted exactly at the 10,000 ms timeout, the GET is retried, and the whole call is refused as "hosting-unavailable" within the 30,000 ms deadline. The SDK, with a request that never answers, gives it up after its timeout and retries it.

Threshold: one attempt to the git hosting gives up at 10,000 ms; no call waits longer than 30,000 ms; the SDK gives a request up at its timeout.

Tool: Vitest with fake timers (packages/studio-helper/test/resilience.test.ts, packages/sdk/test/sdk.test.ts).
