---
id: "e253f7aa-bade-48a8-829a-0ef64f9cb309"
type: "need"
label: "The pipeline is a gate people trust"
kind: "brief"
source: "Hub concern pack: CI/CD pipeline"
---

Every change to Foligraph reaches its users through its pipeline: the npm packages @foligraph/core, @foligraph/cli, @foligraph/sdk, @foligraph/studio-helper and @foligraph/mcp-server, and the static Studio and website built from the same repository. The pipeline decides what a green check means. It has to be written down where changes are reviewed, run where nobody can skip it, publish exactly what was packed and tested and nothing else, reach npm and the cloud without keys that can leak, and answer quickly and reliably enough that people wait for it instead of working around it. The pipeline runs on GitHub Actions: ci.yml runs on every pull request and ends in the gate job ci, which the rules of main require; release.yml runs on pushes to main, packs the packages once in its job pack and publishes those tarballs in its job publish; and the workflow template that content repositories copy signs in to AWS to publish their sites.
