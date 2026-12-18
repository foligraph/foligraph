---
id: "c54b7d7e-ca40-41db-9b01-96045b67ba88"
type: "fitness-fn"
label: "Install refuses lockfile drift"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

Every job of the workflows installs with pnpm install --frozen-lockfile, which fails when pnpm-lock.yaml does not match the manifests, and scripts/check-workflows.mjs refuses a pnpm install without it (or a pnpm add or update) in any workflow. scripts/check-lockfile.mjs reads pnpm-lock.yaml and every package.json of the workspace (the root and pnpm-workspace.yaml's packages) without installing anything, and fails on a dependency whose specifier differs, is missing from the lockfile or is left in it, and on a missing lockfile; it runs in the job checks of ci.yml. The tests bound here run both on synthetic files and on this repository.

Threshold: 0 differences between pnpm-lock.yaml and the package.json files; 0 installs in CI that may change the lockfile.
