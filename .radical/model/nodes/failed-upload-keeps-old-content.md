---
id: "eb8ef914-adc2-4a73-8c70-278168e67389"
type: "scenario"
label: "Failed upload keeps old content"
gherkin: |
  And the CI pipeline reports the failure
  And running the pipeline again builds and activates the Publication of the next commit
given: "the Publication of main at an earlier commit is active"
then: "the Publication of the earlier commit stays active and the SDK keeps returning its content"
when: "uploading the Publication of the next commit fails halfway"
---
