---
id: "1e6ec24f-f767-45a7-83e5-b862036e7688"
type: "fitness-fn"
label: "Published views consistent"
cadence: "triggered"
characteristic: "reliability"
invocation: "automated"
measure: "rt-published-views"
metrics: |
  views.stale == 0
  manifest.missing_fragments == 0
  manifest.orphan_fragments == 0
scope: "holistic"
trigger: "deploy"
---

After each publication, every built view equals a full resolution of its view definition over the graph at that commit (no stale denormalized copy), and every manifest lists exactly the fragments and variants present on the static server. Sensor rt-published-views publishes each fixture with the CLI's publish to a folder target, changes one entry's title, commits and publishes incrementally, then counts: views.stale = variants and fragments of the active Publication that differ from a full plan of the commit (core planPublication); manifest.missing_fragments = keys a Publication record or manifest names that are not stored; manifest.orphan_fragments = stored objects no Publication record names.
