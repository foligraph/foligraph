---
id: "32eeae2d-c02b-4498-9937-e10433c0df35"
type: "scenario"
label: "Publish job cannot rebuild"
given: "a job publish in .github/workflows/deliver.yml that checks the sources out, runs pnpm install --frozen-lockfile && pnpm build and then npm publish --access public"
then: "it refuses the job for publishing outside release.yml, publishing a folder instead of a packed tarball, publishing without --provenance, building and checking out in the job that publishes, and not taking the artifact of the job that packed it; the job publish of release.yml, which needs pack, passes"
when: "the workflow check runs"
---
