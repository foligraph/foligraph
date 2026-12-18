---
id: "7ea4bef0-dc5b-4db2-a282-dd9b74446ce8"
type: "scenario"
label: "Studio in browser with helper"
given: "a local git clone of the content repository at \"~/sites/acme-content\""
then: "the Studio shows the content tree of that folder, and saving the Content Entry \"home\" writes \"content/home/meta.json\" in the folder and commits it through the Studio helper"
when: "the user runs \"<cms> studio\" there and opens the Studio in the browser"
---
