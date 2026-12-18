---
id: "65508a13-d771-4fbc-b3b2-c7eface755fa"
type: "fitness-fn"
label: "Same merge as the helper"
cadence: "triggered"
characteristic: "reliability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

The browser mode merges main into a change with the helper's own merge (merge.ts) against GitHub's and GitLab's APIs over a real git repository: only a field changed on both sides is a conflict, files the Studio does not read come from main, and nothing goes through a proxy. Threshold: every test of packages/studio-helper/test/browser-git.test.ts passes on each pull request.
