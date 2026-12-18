---
id: "21dff378-bca8-4b3f-93f9-12c60784b935"
type: "scenario"
label: "Bundle over budget refused"
given: "an exported site whose page /pricing/ loads 200,000 B of JavaScript that does not compress, and whose page / loads a few bytes"
then: "it measures /pricing/ at over 200 KB gzipped, over the website's budget of 150 KB, and / apart from it, leaving out noModule polyfills"
when: "the fe-js-budget measure reads the export"
---
