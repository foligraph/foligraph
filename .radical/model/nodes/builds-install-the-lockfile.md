---
id: "2ac18ad0-695b-434e-8a32-2abc5210fa12"
type: "requirement"
label: "Builds install the lockfile"
action: "fail the build instead of updating the lockfile or installing something else: every CI job installs with pnpm install --frozen-lockfile, and scripts/check-lockfile.mjs fails the pull request, naming the package and both specifiers"
ears_type: "unwanted-behaviour"
rationale: "A lockfile only reproduces the tested tree if the build refuses to drift from it (pnpm docs, --frozen-lockfile: fails if the lockfile is out of date). The Software supply chain concern takes this as given. pnpm install --frozen-lockfile and scripts/check-lockfile.mjs are the model's decision."
unwanted_condition: "the committed pnpm-lock.yaml does not match a package.json of the workspace, is missing, or a build would resolve a version other than the one in it"
---
