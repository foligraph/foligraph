---
id: "94fd5dd1-2ab9-4b7e-99e9-2f3429b5de7f"
type: "fitness-fn"
label: "No binaries in git"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
measure: "rt-binary-files"
metrics: "repo.binary_files.added == 0"
scope: "atomic"
trigger: "pull-request"
---

A change may not commit binary files into the content repository; assets go to object storage and only their references are committed. Sensor rt-binary-files commits each fixture into a git repository and counts the repo.binary-file findings of the CLI's Check Run over its tracked files (a known binary extension, or bytes that look binary).
