---
id: "5e739d39-e2fa-4866-8c77-0130697d58d4"
type: "requirement"
label: "New vulnerabilities blocked"
action: "fail the job checks of ci.yml on every pull request until the fixed version is used or a reviewed not-affected statement is recorded in scripts/vulnerability-statements.json, while findings without a fix or below high only warn"
ears_type: "unwanted-behaviour"
rationale: "The cheapest vulnerability to fix is the one that never merges (NIST SSDF PW.4; OpenSSF Scorecard Vulnerabilities). Judging the whole lockfile on each pull request, not only what it adds, keeps old findings from hiding; high, critical and a fixed version as the line are the model's decision (ADR Vulnerable dependencies blocked)."
unwanted_condition: "a dependency in pnpm-lock.yaml has a known high or critical vulnerability that has a fixed version"
---
