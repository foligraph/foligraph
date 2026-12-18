---
id: "cb214e3c-ee95-4f97-8144-17448500793a"
type: "scenario"
label: "Studio opens working copy"
gherkin: "And the Studio sends no request to a content API"
given: "a local git clone of the content repository at \"~/sites/acme-content\""
then: "the Studio shows the content tree read from the folders of the working copy"
when: "the user opens the Studio on that folder"
---
