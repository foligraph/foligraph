---
id: "7a730828-d650-4bbc-9a41-8247321b779e"
type: "scenario"
label: "SDK within 10 kB"
given: "the SDK built for release with its client-side cache and retry"
then: "its size is at most 10 kB"
when: "its bundle is minified and gzipped"
---
