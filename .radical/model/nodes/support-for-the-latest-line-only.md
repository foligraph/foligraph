---
id: "3692d6a8-7faf-4d0c-9e8a-4f09719716b8"
type: "adr"
label: "Support for the latest line only"
alternatives: |
  1. Security fixes for the newest two lines: users get time to upgrade, the project back-ports every security fix.
  2. Long-term support lines with a published end date: predictable for users, a lot of work for a small team.
concern: "release-versioning"
consequences: |
  • One line to fix, test and release: a security fix is out as soon as it is merged and released.
  • Users have to keep up: under 0.x every MINOR may break, so breaking releases need an upgrade path in their notes.
  • Users who cannot upgrade run unpatched versions; if that becomes common, long-term support supersedes this decision.
  • Each release that starts a new line needs SECURITY.md updated in the same release pull request, or the check fails.
context: "Foligraph is a small open-source project with no paying customers on contracts. Every older line kept in support multiplies the work of each security fix; supporting only the newest line makes every user keep up. While the version is 0.x a MINOR release may break, so a line has to be counted differently before and after 1.0.0."
date: "2026-12-18"
decision: "Only the newest release line gets fixes: a fix, a security fix included, ships as the next release of that line, and nothing is released on an older line once a newer line has its first release; no maintenance branches are kept. A line is one MINOR version while the version is 0.x (0.1.x, 0.2.x) and one MAJOR version from 1.0.0 on (1.x, 2.x). SECURITY.md at the root says so and lists in its Supported versions table the newest line as supported and older ones as not; it also says how to report a vulnerability privately. scripts/check-release.mjs checks on every pull request and before packing that the table supports exactly the line of the current version and, once there are release tags, that no release came out on a line after a newer one started."
status: "accepted"
---
