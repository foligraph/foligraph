---
id: "357a3189-9d58-4cb0-84ad-a88cc84945de"
type: "scenario"
label: "Broken link blocks merge"
gherkin: "And the Review Request shows \"blog/post-1\" / \"author\" as a broken link"
given: "on \"change/spring-campaign\" the Field \"author\" of \"blog/post-1\" refers to \"authors/john\", which does not exist"
then: "it fails and the merge of the Review Request is blocked"
when: "the Check Run runs"
---
