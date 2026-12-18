---
id: "10ec2aaa-0103-4bcb-bd97-7b273f4261d1"
type: "scenario"
label: "Publish without provenance refused"
given: "a job publish in .github/workflows/deliver.yml that runs npm publish --access public on its folder"
then: "it is refused for publishing outside release.yml, without --provenance and not from the artifact of the job that packed it; the job publish of release.yml, with id-token: write, publishes release-artifacts/$tarball with --provenance and passes"
when: "the workflow check runs"
---
