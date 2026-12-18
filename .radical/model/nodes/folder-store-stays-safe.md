---
id: "7457bdce-93ab-4543-bc85-6a842f73a7c1"
type: "fitness-fn"
label: "Folder store stays safe"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

A folder store reads only files whose name is the hash of their content, and takes no binary file into the repository.

Threshold: 0 reads by anything but a content-hash key, 0 binary files accepted into a folder of the repository

Tool: Vitest (packages/studio-helper/test/assets.test.ts)
