---
id: "b574848b-1f3f-4ac2-a2df-21a36109461d"
type: "scenario"
label: "Build names its version"
given: "the foligraph command built from packages/cli, and the Studio exported from apps/studio, opened on the acme-content repository"
then: "the command prints the version of its package.json and nothing else; the page's generator meta tag reads Foligraph Studio <version> and its html element's data-version holds the version, the one .release-please-manifest.json holds for apps/studio"
when: "foligraph --version and foligraph -v run, and the Studio page loads"
---
