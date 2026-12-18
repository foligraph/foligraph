---
id: "2d895df1-2604-4187-9143-2de5ef14ca31"
type: "scenario"
label: "Critical fixed in time"
given: "advisories GHSA-c8 (critical, open 8 days), GHSA-c6 (critical, 6 days), GHSA-h31 (high, 31 days) and GHSA-h29 (high, 29 days), and GHSA-crit (critical, 30 days) with a reviewed not-affected statement"
then: "GHSA-c8 and GHSA-h31 are past their deadline and the younger ones are not; GHSA-crit is neither blocking nor overdue, but stated"
when: "the audit check judges them on 2026-12-18"
---
