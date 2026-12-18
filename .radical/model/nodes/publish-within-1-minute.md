---
id: "53ae5e19-3d11-44bc-adf6-bcc6b897dcd1"
type: "fitness-fn"
label: "Publish within 1 minute"
cadence: "triggered"
characteristic: "performance-efficiency"
invocation: "automated"
measure: "rt-publish-duration"
metrics: "publish.duration{entries=10000} <= 60 s"
scope: "holistic"
trigger: "nightly"
---

Time from a merge to main to all affected views, variants, fragments and manifests being on the static server, for a repository of 10,000 entries. Sensor rt-publish-duration, nightly: generates the 10,000-entry benchmark repository, publishes it in full with a real `foligraph publish --target <folder>` process, commits the typical one-entry change (an article's title) and times the publish process of that commit from start to exit (publish.duration{entries=10000}; the full publish is reported with build=full). Measuring every publish run of the CI pipeline waits for GitHub Actions.
