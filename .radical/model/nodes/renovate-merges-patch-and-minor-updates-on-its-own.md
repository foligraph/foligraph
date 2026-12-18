---
id: "88e7015c-bbe8-4687-b30f-d346e2610b2f"
type: "adr"
label: "Renovate merges patch and minor updates on its own"
alternatives: |
  1. One weekly grouped pull request a person merges: more control, more drift, one more chore a week.
  2. Dependabot with automerge through a workflow of our own: the cooldown covers the release age, the merge logic is ours to keep.
  3. Exact versions in every package.json: every update a commit; the lockfile already pins.
  4. A licence scanner service (FOSSA, Snyk): richer reports, an account and a token for what pnpm licenses already lists.
concern: "dependency-hygiene"
consequences: |
  • Most updates land three days after release, in steps small enough that a failing one is easy to read.
  • The build is the only reviewer of a patch or minor update: it has to be one the team would release on (ADR "A test pyramid"), or automerge ships breakage unattended.
  • Most of the toolchain is still 0.x (esbuild) or majors behind (Vitest 2): those updates wait for a person, and are where the work is.
  • A drifted lockfile fails on the pull request that drifted it, before any install.
  • A dependency with a licence outside the list fails the pull request that adds it; an exception is a reviewed line in scripts/license-policy.json.
  • Renovate needs the app installed on the GitHub repository and permission to merge; until then nothing updates on its own.
context: "Foligraph is built from third-party packages that keep moving whether or not we follow: Next.js and React (the Studio, the website), the AWS SDK (the CLI, the helper), ajv (the core), the MCP SDK and zod (the MCP server), Vitest, Playwright and TypeScript to build and test. It is one pnpm 9 workspace with one committed pnpm-lock.yaml. The forces: a dependency left alone for a year is upgraded in one painful jump, while small frequent updates each cost minutes; a bot that merges on its own needs tests worth trusting (the Test strategy concern), and one that only opens pull requests buries the team under them; ranges without a lockfile build something different each week; a package nobody imports any more is still installed and patched; and a licence that forbids what we do is found at the worst time, after the packages are published under MIT. Known vulnerabilities, provenance and SBOMs are the Software supply chain concern; this one decides how the dependencies are kept current, pinned, used and licensed."
date: "2026-12-18"
decision: "Renovate (the Mend-hosted GitHub app, once the repository is on GitHub) opens one pull request per dependency update from renovate.json at the root, labelled dependencies, and pins the actions of the workflows by digest (helpers:pinGitHubActionDigests). Patch and minor updates of packages at 1.0.0 or above merge on their own once the release has been public for 3 days (minimumReleaseAge) and every required check passed: automergeType pr with platformAutomerge, so GitHub merges only when the gate job ci is green, and ignoreTests is never set. Major updates (labelled major-update) and every update of a 0.x package (labelled pre-1.0) wait for a person. Lockfile maintenance runs weekly (before 6am on Monday), as a pull request a person merges. The workspace packages (@foligraph/*) are left to release-please. Pinning: ranges in each package.json, exact versions in the committed pnpm-lock.yaml; every CI job installs with pnpm install --frozen-lockfile, and scripts/check-lockfile.mjs (job checks of ci.yml) fails a pull request whose lockfile does not match a package.json. Licences: the production dependencies of every package (pnpm licenses list --json --prod) carry only licences scripts/license-policy.json allows (MIT, MIT-0, ISC, Apache-2.0, BSD-2-Clause, BSD-3-Clause, 0BSD, CC0-1.0, Unlicense, BlueOak-1.0.0, Python-2.0, OFL-1.1 for the bundled fonts, CC-BY-4.0 for caniuse-lite's build-time data), or a recorded exception with its reason (libvips, LGPL-3.0-or-later, an optional native dependency of next that the static exports never use or ship); scripts/licenses.mjs checks it in the job checks and the sensor repo-licenses counts the violations. Renovate over Dependabot because Dependabot cannot merge on its own."
status: "accepted"
---
