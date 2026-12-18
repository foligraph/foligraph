---
id: "93d64875-5935-4e88-9638-0d94aed74831"
type: "adr"
label: "Semantic versions"
alternatives: |
  1. Calendar versions: they say how old a release is, not whether it breaks anything.
  2. A version per package (independent versioning): exact numbers per package, but users must work out which versions go together.
  3. Numbers chosen by hand at release time: how a breaking change ends up in a patch release.
concern: "release-versioning"
consequences: |
  • Users and their tools can tell from the number whether an upgrade may break them; under 0.x a MINOR may break, which SECURITY.md says.
  • One version for all packages means a release of one package bumps them all, even those that did not change; in return any set of @foligraph packages of one version works together.
  • Breaking changes become visible, which pushes towards additive changes first.
  • Immutable releases are a GitHub setting a maintainer turns on once the repository is there; until then nothing enforces it beyond npm.
  • The Studio's commit is empty in builds made outside git or CI.
context: "Users install the @foligraph packages with version ranges, and Renovate or Dependabot in their repositories decide from the number alone whether an update may merge on its own. The packages depend on each other and are released together; the Studio is released with them. Foligraph is young (0.1.0) and its interfaces still change. A number typed by hand ends up saying patch over a breaking change; a release whose tag or assets can change after publication is not the one its users tested; and support's first question is which version a user runs."
date: "2026-12-18"
decision: "Every release is numbered by Semantic Versioning 2.0.0, computed by release-please from the commit types, never typed by hand: a breaking change (feat! or a BREAKING CHANGE footer) raises MAJOR, a feat raises MINOR, anything else PATCH; while MAJOR is 0 a breaking change raises MINOR (bump-minor-pre-major), and 1.0.0 is declared when the packages are stable. All packages and the Studio share one version (linked-versions); each is tagged <component>-v<version> on the commit it was released from, and .release-please-manifest.json holds the current version. A version is released once: npm refuses a version twice, and GitHub immutable releases are turned on for the repository so a published tag and its assets never change; a correction is a new version. Each build names its version: foligraph --version and -v print it, and every page the Studio exports carries it in its generator meta tag (Foligraph Studio <version>) and in the data-version and data-commit attributes of its html element. scripts/check-release.mjs checks on every pull request and before packing that the versions are valid and shared, each changelog section has the number its notes call for, and no version or tag appears twice."
status: "accepted"
---
