---
id: "1332f1e8-b9ac-4b0b-82a7-635f84694a35"
type: "fitness-fn"
label: "Deprecated names warn with a release"
cadence: "triggered"
characteristic: "compatibility"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

A test renames the configuration of a git copy of the acme fixture to its deprecated name cms.config.json (with contentDir "pages") and runs `foligraph check`: the check passes, the configuration is honoured (the content is read from pages/), and the only finding is the warning "config.deprecated-name" on cms.config.json that names the new name foligraph.config.json and the release that stops reading the old one, Foligraph 1.0.0.

Threshold: every deprecated name keeps working and warns with its replacement and its removal release; 0 deprecations without a release.

Tool: Vitest (packages/cli/test/cli.test.ts).
