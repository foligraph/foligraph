---
id: "ea6d76ca-fbad-415f-a86b-56dc592600ed"
type: "scenario"
label: "Upload asset in Studio"
gherkin: "And \"content/home/meta.json\" on \"change/spring-campaign\" refers to that key"
given: "the editor works on the Change \"spring-campaign\" in the Studio"
then: "the Studio sends \"hero.jpg\" straight to the object storage with the editor's local cloud credentials, and the Asset is stored under the key of its content hash"
when: "they upload \"hero.jpg\" to the asset field \"image\" of the Content Entry \"home\""
---
