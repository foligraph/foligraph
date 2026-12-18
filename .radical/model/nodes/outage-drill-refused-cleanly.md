---
id: "12957a49-e6de-4f87-8ebf-a60b6fa2af48"
type: "fitness-fn"
label: "Outage drill: refused cleanly"
cadence: "triggered"
characteristic: "reliability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

Tests cut the git hosting off and run what needs it. In the Studio's browser mode a commit with every call to the hosting failing (a fake GitHub that refuses connections) must be refused with 503 "hosting-unavailable" and the message "GitHub is not answering: try again in a moment" within the 30,000 ms deadline, leave the branch in the hosting where it was, and keep the edits in the working copy; once the hosting answers again the same commit goes through. The helper, asked for a change's review while the hosting is down, must answer 503 with Retry-After and the code "hosting-unavailable". A publish whose upload fails halfway must leave the previous Publication active (S3 side).

Threshold: with the hosting down, 100 % of the actions tried are refused as temporary within 30,000 ms, with 0 changes in the hosting and 0 edits lost.

Tool: Vitest (packages/studio-helper/test/resilience.test.ts, packages/cli/test/cli.test.ts) over the fake hosting of packages/studio-helper/test/fake-hosting.ts on a bare git repository.
