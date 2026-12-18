---
id: "aff93a0c-331c-45fb-84d2-8b02d7967bc8"
type: "scenario"
label: "Malformed tag refused"
given: "the components core, cli and studio-helper"
then: "the first three pass, and cli-v1.02.0, release-5 and web-v1.0.0 are refused as not <component>-v<semantic version>; a CHANGELOG.md section for 1.02.0 is refused as not a semantic version"
when: "the release check reads the tags core-v0.1.0, cli-v1.2.3-rc.1, studio-helper-v2.0.0, cli-v1.02.0, release-5 and web-v1.0.0"
---
