---
id: "f472923c-3d78-44f3-8351-a1a6de9f1d35"
type: "scenario"
label: "Pages and subpages as folders"
gherkin: "And its subfolder \"content/about/team\" holds its own index.md and meta.json"
given: "the Content Entry \"about\" (a page) with the child entry \"team\" (a subpage)"
then: "the folder \"content/about\" holds index.md and meta.json"
when: "the content is saved"
---
