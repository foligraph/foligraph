---
id: "35a0cfa4-5d33-4494-b7f4-90dd7f4da7c5"
type: "adr"
label: "Vulnerable dependencies blocked"
alternatives: |
  1. Block only advisories a pull request adds (GitHub dependency review): old findings would not block, but nothing would force them to be fixed.
  2. Report with deadlines only, no gate: no blocked work, but the backlog grows.
  3. Snyk or Mend with reachability analysis: fewer false alarms, but a paid service and an account for an open-source project.
concern: "supply-chain"
consequences: |
  • New known vulnerabilities with a fix do not reach main, and old ones keep the gate red until fixed or stated, so the check fails today: on 2026-12-18 pnpm audit reports 9 blocking and 10 overdue findings (vitest, vite and tinypool in the tests, postcss through next and zod in mcp-server in production, and lighthouse's tools); fixing them needs dependency upgrades.
  • A finding with no fixed version does not block, but still has its deadline.
  • pnpm audit needs the npm registry: without it the check and the sensor cannot judge, and the sensor measures nothing.
  • Pinned actions change only through Renovate pull requests, which are reviewed like code.
context: "Most of what Foligraph ships and builds with is code we did not write: 161 production packages and many more for the build and tests, resolved through pnpm-lock.yaml. Known vulnerabilities in them are exploited within days of disclosure. A GitHub Action, a docker:// image or a downloaded tool referenced by a tag can be moved by whoever controls it and run with the workflow's token. Updates arrive through Renovate (ADR Renovate merges patch and minor updates on its own); the published tarballs are decided in ADR Signed provenance verified on publish."
date: "2026-12-18"
decision: "Every pull request runs node scripts/audit.mjs in the job checks of ci.yml: pnpm audit --json over the whole lockfile, where a high or critical advisory that has a fixed version fails the job, and so the gate; advisories below high, or without a fixed version yet, only warn. Every finding, in production and development dependencies alike, is fixed within 7 days of the advisory's publication when critical and 30 days when high, or gets a reviewed not-affected statement in scripts/vulnerability-statements.json (advisory, package, reason, reviewer, date), which takes it out of the blocking and overdue ones. The sensor repo-audit counts blocking and overdue findings for the model, nightly and on pull requests. Every action in .github/workflows and templates/github/workflows is pinned to a full commit SHA with its version in a comment, every docker:// image to a sha256 digest, and every download to a sha256 checksum checked in the same step; scripts/check-workflows.mjs refuses anything else, and Renovate (helpers:pinGitHubActionDigests) proposes new SHAs as pull requests. pnpm audit was chosen over OSV-Scanner and GitHub dependency review because it reads the pnpm lockfile directly and needs no extra tool; dependency review can be added once the repository is on GitHub."
status: "accepted"
---
