---
id: "c13efba3-3e9f-47b5-8a8a-2346e5e89273"
type: "fitness-fn"
label: "Static delivery only"
cadence: "triggered"
characteristic: "flexibility"
invocation: "automated"
measure: "rt-static-delivery"
metrics: |
  publication.non_static_files == 0
  sdk.requests.non_get == 0
scope: "holistic"
trigger: "release"
---

Delivery needs no server-side code: a publication consists only of static JSON files, and the SDK reads them from any static host (e.g. an S3 bucket) with plain GET requests. Sensor rt-static-delivery publishes each fixture with the CLI's publish to a folder target and reads every view, variant and fragment with the built SDK from a static server over that folder that answers GET and HEAD only: publication.non_static_files = files that are not JSON documents; sdk.requests.non_get = SDK requests whose method is not GET.
