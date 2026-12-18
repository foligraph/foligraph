---
id: "e8738b1c-0d68-492b-86cb-728d8d3b00ac"
type: "fitness-fn"
label: "Second writer gets a conflict"
cadence: "triggered"
characteristic: "functional-suitability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

Tests let two writers commit to one change branch from the same tip: with the helper, another clone pushes first and the editor's push is refused (git: not a fast forward); in browser mode, the branch is moved in the hosting behind the Studio's back on GitHub (the ref update without force) and on GitLab (the tip checked before the commit). Each time the second write is refused with 409 "push-failed", the branch in the hosting keeps the first writer's commit, and the second writer's commit or edits stay in the working copy.

Threshold: of two writes from the same tip, exactly 1 lands and 1 is refused with a conflict; 0 commits lost.

Tool: Vitest (packages/studio-helper/test/git.test.ts, packages/studio-helper/test/browser-git.test.ts) on bare git repositories, with the fake GitHub and GitLab of packages/studio-helper/test/fake-hosting.ts.
