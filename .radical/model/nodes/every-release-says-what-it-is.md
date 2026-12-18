---
id: "7d9b437e-2532-41da-b4b0-78d8f90c5f2b"
type: "need"
label: "Every release says what it is"
kind: "brief"
source: "Hub concern pack: Release and versioning"
---

People and tools outside the project take Foligraph's releases: the npm packages @foligraph/core, @foligraph/cli, @foligraph/sdk, @foligraph/studio-helper and @foligraph/mcp-server, released together under one version with the Studio. They need to know which version they run, what changed in it, whether upgrading breaks them, and how long it will get fixes. Every release has to answer those questions the same way, from a process that runs without heroics and leaves a release as it was published. Each package keeps a CHANGELOG.md; SECURITY.md at the root holds a Supported versions table; releases are tagged <component>-v<version>; the foligraph command answers --version, and the Studio names its version in its pages.
