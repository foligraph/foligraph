---
id: "faa3e2b8-1df2-4642-a64f-98c6966e9232"
type: "scenario"
label: "Vulnerable upgrade blocked"
given: "pnpm audit advisories GHSA-crit (critical, lib-a, fixed in >=1.0.1), GHSA-low (low, lib-b) and GHSA-nofix (high, lib-c, no fixed version)"
then: "only GHSA-crit blocks; GHSA-low and GHSA-nofix only warn"
when: "the audit check judges them"
---
