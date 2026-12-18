---
id: "9b9bf3c8-d534-40d9-92c6-1de30099ab7a"
type: "scenario"
label: "Minor update merges itself"
given: "renovate.json, and the dependency marked at 15.0.12 and esbuild at 0.24.2"
then: "the minor update of marked merges on its own at 3 days and not at 2, its major update waits labelled major-update, and both updates of esbuild wait labelled pre-1.0"
when: "marked has a minor update 2 days old and then 3 days old, and a major update, and esbuild has a patch and a minor update"
---
