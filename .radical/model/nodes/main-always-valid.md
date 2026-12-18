---
id: "baebd5e9-ace8-429c-978d-231405bf609a"
type: "fitness-fn"
label: "Main always valid"
cadence: "triggered"
characteristic: "functional-suitability"
invocation: "automated"
measure: "rt-main-valid"
metrics: |
  checks.errors{branch=main} == 0
  links.broken{branch=main} == 0
  assets.missing{branch=main} == 0
scope: "holistic"
trigger: "deploy"
---

Every commit on main passes the CLI checks: content against the metamodel, the metamodel and view definitions against their JSON Schemas, links between entries and referenced assets. Sensor rt-main-valid runs the CLI's Check Run on each fixture committed on main: checks.errors = error findings, links.broken = content.broken-link findings, assets.missing = asset fields whose value is no content-hash key or, where the asset store is a folder of the repository, has no file there (an S3 store is not read). That failed checks block merges waits for GitHub (the required status check).
