---
id: "c13b6421-c997-4b18-b7b5-868f40d47a2c"
type: "scenario"
label: "Studio without layout shift"
gherkin: "And the screen meets the Core Web Vitals thresholds of the \"Studio Web Vitals\" fitness function"
given: "the Studio opened on a working copy of 10,000 Content Entries"
then: "no element of the screen moves (layout shift 0)"
when: "the user opens the entry editor of \"home\" while its Assets and the Review Request status load"
---
