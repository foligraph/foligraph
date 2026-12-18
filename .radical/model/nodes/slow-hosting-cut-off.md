---
id: "e7fc449a-7fb8-4000-979d-1e561b3c0045"
type: "scenario"
label: "Slow hosting cut off"
given: "a git hosting that never answers, and a static server that does not answer a request"
then: "each attempt to the hosting is aborted at 10,000 ms and the call is refused as \"hosting-unavailable\" within 30,000 ms; the SDK gives its request up at its timeout and retries it"
when: "the helper calls the hosting with its production settings, and the SDK reads the views"
---
