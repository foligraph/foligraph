---
id: "f3f49de0-71d0-4de3-b8a4-f2e6e9eeda13"
type: "scenario"
label: "Brief failure absorbed"
given: "a git hosting that answers 503 once and then 200"
then: "the first call succeeds on its first retry; the second gives up after 3 retries, each wait below 250 ms doubled and differing between two runs; the third is not retried; the fourth waits 2000 ms; the SDK stops after 3 retries"
when: "it is called, and then a hosting that always answers 503, one that answers 400, one that answers 429 with Retry-After: 2, and a static server that always answers 503"
---
