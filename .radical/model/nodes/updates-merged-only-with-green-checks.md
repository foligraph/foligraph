---
id: "7d9de09e-c10d-4bf4-a383-95b0a82b8219"
type: "fitness-fn"
label: "Updates merged only with green checks"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

An update merges on its own only through its pull request once the required checks passed: every automerge rule of renovate.json has automergeType pr and platformAutomerge (GitHub merges when the gate job ci is green), and no rule sets ignoreTests; ci.yml runs on every pull request, with no branch or path filter that would leave a Renovate branch out, and its gate fails unless every job succeeded. The tests bound here check both. Once the repository is on GitHub, a weekly look at the merged pull requests labelled dependencies (gh pr list --label dependencies with statusCheckRollup) will confirm it after the fact; that waits for GitHub.

Threshold: 0 automerge rules that could merge without the required checks; 0 pull requests ci.yml leaves out.
