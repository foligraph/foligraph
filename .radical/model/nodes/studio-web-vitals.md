---
id: "eb50bbe4-fc3a-4c07-9881-fe409d9049ef"
type: "fitness-fn"
label: "Studio Web Vitals"
cadence: "triggered"
characteristic: "performance-efficiency"
invocation: "automated"
measure: "fe-lighthouse"
metrics: |
  web.lab.lcp.max{app=studio,device=desktop} <= 2500 ms
  web.lab.fcp.max{app=studio,device=desktop} <= 1800 ms
  web.lab.tbt.max{app=studio,device=desktop} <= 200 ms
  web.lab.score.min{app=studio,device=desktop,category=performance} >= 90
scope: "holistic"
trigger: "pull-request"
---

On every pull request the fe-lighthouse sensor starts the real Studio helper (startHelper of @foligraph/studio-helper, with no git hosting) on a git working copy of the fixture acme-content with a change "spring-campaign", serving the Studio's static export (apps/studio/out), and runs Lighthouse 12 three times with its desktop preset on the Studio's main screens: / (the content of the working copy), /changes/ and /changes/review/?name=spring-campaign, with the helper's session token in the address. It keeps the reports, one per screen and run, in the Lighthouse CI folder at the repository's root (ignored by git); it writes the median per screen as web.lab.* labelled app=studio, page and device=desktop, and the worst screen as web.lab.<metric>.max{app=studio,device=desktop} and web.lab.score.min{app=studio,device=desktop,category}. Lighthouse is a lab measurement: interactivity is held by Total Blocking Time, the lab's stand-in for INP. The Studio is built first (pnpm --filter @foligraph/studio build).

Threshold: for the slowest main screen of the Studio on a desktop, the median of three runs: LCP within 2500 ms, FCP within 1800 ms, TBT within 200 ms, and a performance score of at least 90. Measured on 2026-12-18: LCP 1533 ms, FCP 325 ms, TBT 0 ms, performance 95.

Run it: node scripts/sensors/fe-lighthouse.mjs, or radical sense run, which keeps what it measures.
