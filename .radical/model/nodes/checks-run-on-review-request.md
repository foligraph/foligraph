---
id: "757448e7-e619-42b7-8aa8-3f19b8aa8a98"
type: "scenario"
label: "Checks run on Review Request"
gherkin: "And reports a pass on the Review Request"
given: "the Review Request of \"spring-campaign\" is opened"
then: "the Check Run validates the content against the Metamodel, the links between entries and the referenced Assets"
when: "the CI pipeline runs the CLI"
---
