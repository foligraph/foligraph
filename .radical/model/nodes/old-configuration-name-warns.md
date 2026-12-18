---
id: "66aeaa9c-bd8e-443e-8f77-c3f4cc7abce6"
type: "scenario"
label: "Old configuration name warns"
given: "a git copy of the acme fixture whose configuration is cms.config.json with contentDir \"pages\""
then: "the check passes, the content is read from pages/, and its only finding is the warning \"config.deprecated-name\" on cms.config.json naming foligraph.config.json and Foligraph 1.0.0"
when: "foligraph check runs"
---
