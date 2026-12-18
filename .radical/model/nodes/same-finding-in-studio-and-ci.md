---
id: "36b68bf4-5d8f-48ee-ad12-960c974728b6"
type: "scenario"
label: "Same finding in Studio and CI"
gherkin: "And the SDK package's dependencies do not include the core package"
given: "the Field \"author\" of \"blog/post-1\" refers to \"authors/john\", which does not exist"
then: "the Studio and the Check Run report the same finding, naming \"blog/post-1\", the Field \"author\" and the missing entry \"authors/john\""
when: "the editor saves \"blog/post-1\" in the Studio and the CLI checks the Change's Review Request in CI"
---
