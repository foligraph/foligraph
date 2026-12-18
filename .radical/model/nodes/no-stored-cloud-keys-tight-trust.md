---
id: "1075a35e-2dac-4dba-a10e-33cb8efdb948"
type: "fitness-fn"
label: "No stored cloud keys, tight trust"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

scripts/check-workflows.mjs reads every workflow under .github/workflows and templates/github/workflows and fails on a step that reads secrets.AWS_*, NPM_TOKEN or NODE_AUTH_TOKEN, on aws-access-key-id or aws-secret-access-key passed to a login, on aws-actions/configure-aws-credentials without role-to-assume or in a job without id-token: write, and on npm publish in a job without id-token: write. It runs in the job checks of ci.yml on every pull request; the tests bound here run it on a workflow with stored keys and on the content-repository template, whose jobs publish, remove-preview and collect-assets alone get id-token: write. The trust policies of the users' AWS roles and the npm trusted-publisher settings live outside this repository and are not read: they are configured and kept by a person.

Threshold: 0 stored npm or AWS credentials read by a workflow; 0 cloud or npm sign-ins without OIDC.
