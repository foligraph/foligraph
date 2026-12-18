---
id: "1d9224ce-44d7-42ad-9bb9-48b32526552a"
type: "fitness-fn"
label: "Content folder format"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
measure: "rt-content-folders"
metrics: "content.folders.invalid == 0"
scope: "atomic"
trigger: "pull-request"
---

Every content folder holds exactly index.md and meta.json plus child folders, nothing else, so content stays readable and diffable in git. Sensor rt-content-folders: commits each fixture into a git repository and reads it with the core (readRepository), counting the folders with a format finding (format.extra-file, format.missing-meta, format.missing-index).
