---
id: "64c196eb-6770-4c67-9b5d-d02131e5bf25"
type: "fitness-fn"
label: "Tarballs hold only what ships"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

scripts/check-tarballs.mjs lists what npm would pack for each published workspace package (npm pack --dry-run --json --ignore-scripts) and fails on a "files" entry other than dist or schemas, on any file outside dist and schemas but package.json, README.md and CHANGELOG.md, on a script that runs when the package is installed (preinstall, install, postinstall, prepare) and on a declared command missing from the tarball. The job pack of release.yml runs it before packing, and the tests bound here run it on a wrong package and on the five @foligraph packages, in the test job of every pull request.

Threshold: 0 files outside dist, schemas, package.json, README.md and CHANGELOG.md in any published tarball; 0 install scripts.
