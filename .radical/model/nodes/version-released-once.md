---
id: "da6db53c-752e-4e4c-8912-dd8f46f304e6"
type: "scenario"
label: "Version released once"
given: "a CHANGELOG.md with two sections for 1.0.1, and the tags core-v1.0.0 and core-v1.0.0+build.2"
then: "it refuses 1.0.1 as released twice and core-v1.0.0+build.2 as released twice"
when: "the release check reads them"
---
