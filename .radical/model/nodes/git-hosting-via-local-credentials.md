---
id: "5683bfd6-8e6b-4273-8bc8-28200079fc2a"
type: "requirement"
label: "Git hosting via local credentials"
action: "push the branches of changes through the editor's local git (SSH or its credential helper) and call the git hosting's pull/merge request API with a token taken from the gh/glab CLI or from the editor's environment variable, never asking for or storing credentials of its own"
ears_type: "ubiquitous"
rationale: "With no accounts of its own, the system acts with the rights the editor already has in the git hosting."
---
