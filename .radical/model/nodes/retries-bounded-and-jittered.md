---
id: "b2a7e193-979c-404f-a3fd-ffa04b6fe3a8"
type: "fitness-fn"
label: "Retries bounded and jittered"
cadence: "triggered"
characteristic: "reliability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

Tests point HostingApi, with its production settings (HOSTING_RETRY) and its waits recorded instead of slept, at a scripted fake hosting: answering 503 once and then 200, the call succeeds on its first retry; always answering 503, it makes exactly 3 + 1 attempts, each wait is in [0, 250 ms × 2^n), and two runs wait differently (jitter); a 400 is not retried; a 429 with Retry-After: 2 waits 2000 ms; a Retry-After of 120 s, past the 30,000 ms deadline, is refused at once and passed on as retryAfter. The SDK, against a static server answering 503, stops after 3 retries and waits what a 429's Retry-After asks.

Threshold: at most 3 retries of a transient failure, waits jittered and never shorter than Retry-After, 1 attempt for any other 4xx.

Tool: Vitest (packages/studio-helper/test/resilience.test.ts, packages/sdk/test/sdk.test.ts).
