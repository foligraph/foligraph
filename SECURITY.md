# Security policy

## Supported versions

Only the newest release line of the Foligraph packages (`@foligraph/core`, `@foligraph/cli`, `@foligraph/sdk`,
`@foligraph/studio-helper`, `@foligraph/mcp-server`, and the Studio released with them) gets fixes. The packages are
released together under one version. While the version is 0.x, a line is one MINOR version (a breaking change raises
MINOR); from 1.0.0 on, a line is one MAJOR version. A fix, a security fix included, ships as the next release of the
newest line; nothing is released on an older line once a newer line has its first release, and no maintenance
branches are kept. To get a fix, upgrade to the newest release.

| Version | Supported |
| ------- | --------- |
| 0.1.x   | ✅        |
| < 0.1   | ❌        |

`node scripts/check-release.mjs` checks that this table lists the line of the packages' current version, and no other,
as supported.

## Reporting a vulnerability

Please report a vulnerability privately, through the repository's private vulnerability reporting (Security, then
"Report a vulnerability"), not in a public issue. Say which package and version it affects and how to reproduce it.
You get an answer within 7 days; a fix of a critical vulnerability is released within 7 days of its confirmation,
of a high one within 30 days.

Each release keeps, with its GitHub release, the CycloneDX SBOM of every package (what it was built from), and the
packages are published from GitHub Actions with npm provenance: `npm audit signatures` verifies that an installed
version was built from this repository by its release workflow.
