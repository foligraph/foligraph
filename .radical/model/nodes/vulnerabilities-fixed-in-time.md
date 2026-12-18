---
id: "2d1f2a54-29d7-4be0-ba51-94071237e622"
type: "requirement"
label: "Vulnerabilities fixed in time"
action: "upgrade, replace or patch it within 7 days for critical and 30 days for high from the advisory's publication, or record a reviewed not-affected statement in scripts/vulnerability-statements.json"
ears_type: "state-driven"
precondition: "a dependency in pnpm-lock.yaml has a known critical or high vulnerability"
rationale: "Known vulnerabilities in components are among the most exploited weaknesses; a deadline per severity turns findings into fixes (OWASP Top 10 A06:2021; NIST SSDF RV.2). The 7 and 30 days are the model's decision (ADR Vulnerable dependencies blocked)."
---
