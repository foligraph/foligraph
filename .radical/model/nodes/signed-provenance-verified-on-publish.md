---
id: "f2e0f0a7-78ef-4d33-9c28-bc874b0ea136"
type: "adr"
label: "Signed provenance verified on publish"
alternatives: |
  1. Publish with an npm automation token and no provenance: simpler, but nothing ties a version to a commit and the token can leak.
  2. Sign tarballs with a long-lived key (npm's legacy signing, PGP): works offline, but the key becomes a secret to keep and rotate.
  3. Build L3 with an isolated provenance generator (slsa-github-generator): stronger against a compromised build step, more to set up and keep working for five packages.
concern: "supply-chain"
consequences: |
  • A version built on a laptop or a fork cannot be published as Foligraph: it has no provenance for this repository, and npm audit signatures shows it.
  • Each package's trusted publisher (this repository, release.yml) is set up once on npmjs.com by a maintainer, and the rules of main on GitHub; until both exist the first publish and the protection wait for a person.
  • Provenance depends on GitHub's OIDC issuer and Sigstore's transparency log being reachable when publishing.
  • A file a package needs at run time must live under dist or schemas, or the tarball check fails.
  • SBOMs describe what pnpm installed for the package's production dependencies, not what a user's own lockfile resolves.
context: "Foligraph ships five npm packages (@foligraph/core, cli, sdk, studio-helper, mcp-server) that users install into their own machines and pipelines, plus a workflow template they copy. There is no server and no container image: a package tarball is what runs. The forces: a package published from a laptop or a fork carries whatever was in that working copy, and nobody can trace it to a commit; files slipped into a tarball (sources, tests, keys, an install script) run or leak on every user's machine; long-lived npm tokens are stolen from pipelines; and when the next widespread vulnerability is announced, users and we ask which released versions contain it. The lockfile and updates are decided in ADR Renovate merges patch and minor updates on its own; known vulnerabilities and pinning in ADR Vulnerable dependencies blocked; the pipeline in ADR Pipeline as code."
date: "2026-12-18"
decision: "Packages are published only by the job publish of release.yml on a GitHub-hosted runner, with npm publish --provenance through npm trusted publishing (GitHub's OIDC token, no npm token), so npm signs a SLSA provenance statement naming this repository, release.yml and the commit. The job verify then installs the versions just published and runs npm audit signatures. What is published is the tarball the job pack made with pnpm pack after the build and checks; each holds only package.json, README.md, CHANGELOG.md, LICENSE, dist and schemas, with no install script, which scripts/check-tarballs.mjs checks before packing and the test suite checks on every pull request. Beside each tarball scripts/pack.mjs writes a CycloneDX 1.5 SBOM of the package (scripts/sbom.mjs), which the job publish attaches to the package's GitHub release, so that which released versions an advisory reaches is answered from those files (affectedReleases). Changes reach main only through pull requests approved by someone other than the author with the gate job ci passed, under the rules of main. CodeQL (.github/workflows/codeql.yml, security-extended queries over the TypeScript and JavaScript and over the workflows) analyses every pull request, main and the code weekly; its alerts are fixed, or dismissed with a reason, in code scanning. OpenSSF Scorecard (.github/workflows/scorecard.yml, weekly and on pushes to main) scores the repository's practices, measured by the sensor repo-scorecard."
status: "accepted"
---
