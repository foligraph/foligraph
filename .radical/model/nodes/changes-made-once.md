---
id: "c02b69b5-cfda-4564-9a15-59ce5df95de2"
type: "fitness-fn"
label: "Changes made once"
cadence: "triggered"
characteristic: "reliability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

GitHub and GitLab take no Idempotency-Key, so Foligraph makes its changing calls safe instead. Tests lose the answer to a call that changed something: opening a pull request that the hosting opened but answered 502 must leave exactly 1 pull request (the open one of the branch is looked up, the POST is not repeated); moving a branch whose ref update was applied but answered 502 must retry only the ref update (to the same commit, a no-op), make the commit once, and leave the branch 1 commit ahead.

Threshold: 0 duplicated pull requests or commits after a lost answer; only calls marked safe to repeat are retried.

Tool: Vitest (packages/studio-helper/test/resilience.test.ts) with the fake GitHub of packages/studio-helper/test/fake-hosting.ts on a bare git repository.
