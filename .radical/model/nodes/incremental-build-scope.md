---
id: "17336a1b-3510-4d49-b18e-ee2adf52956f"
type: "fitness-fn"
label: "Incremental build scope"
cadence: "triggered"
characteristic: "performance-efficiency"
invocation: "automated"
measure: "rt-incremental-build"
metrics: |
  build.views.rebuilt_unaffected == 0
  build.fragments.uploaded_unchanged == 0
scope: "holistic"
trigger: "nightly"
---

On the 10,000-entry benchmark repository, a change of one entry rebuilds only the built views whose projection includes that entry; no other view, variant or fragment is uploaded again. Sensor rt-incremental-build: publishes the repository in full to a folder target with the CLI's publish, then commits and publishes incrementally two one-entry changes (an article's title, then its author), recording every upload. build.views.rebuilt_unaffected = views rebuilt whose manifest came out unchanged; build.fragments.uploaded_unchanged = objects uploaded that the store held or the previous Publication had; it also reports build.views.reused_stale (views kept that a full build of the commit makes differently).
