---
id: "996feb30-a439-47b0-8ac6-fb41136a9c82"
type: "scenario"
label: "Clean refusal"
given: "a git hosting that refuses every connection"
then: "the commit is refused with 503 \"hosting-unavailable\" within 30,000 ms, the branch in the hosting is unchanged and the edits are kept, and go through once the hosting answers; the helper answers 503 with Retry-After: 10"
when: "the editor commits a change in the Studio's browser mode, and the Studio asks the helper for a change's review"
---
