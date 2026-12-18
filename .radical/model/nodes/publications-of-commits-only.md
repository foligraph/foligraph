---
id: "990f4cf0-152a-4eb6-aa1a-b04ccc7596d6"
type: "fitness-fn"
label: "Publications of commits only"
cadence: "triggered"
characteristic: "reliability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

Tests run `foligraph publish` (the CLI's publish command on a git copy of the acme fixture, to a folder target): with an uncommitted edit of content/home/meta.json it is refused and the pointer keeps the last Publication; with --commit naming another commit than the one checked out it is refused; once committed it publishes that commit. With an upload that fails halfway the pointer stays at the previous Publication and the run can be repeated; content that fails its checks is not published.

Threshold: 0 Publications of uncommitted edits or of commits that fail their checks; 0 pointers switched before every object is stored.

Tool: Vitest (packages/cli/test/cli.test.ts).
