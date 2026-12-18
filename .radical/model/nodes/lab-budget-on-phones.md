---
id: "01414534-b657-44a7-af11-bfa85531cc99"
type: "fitness-fn"
label: "Lab budget on phones"
cadence: "triggered"
characteristic: "performance-efficiency"
invocation: "automated"
measure: "fe-lighthouse"
metrics: |
  web.lab.lcp.max{app=website,device=mobile} <= 2500 ms
  web.lab.cls.max{app=website,device=mobile} <= 0.1
  web.lab.tbt.max{app=website,device=mobile} <= 200 ms
scope: "atomic"
trigger: "pull-request"
---

On every pull request the fe-lighthouse sensor serves the website's static export (apps/website/out) on loopback, gzipped as a static host serves it, and runs Lighthouse 12 (node_modules/.bin/lighthouse, headless, in the Chrome installed on the machine; CHROME_PATH to choose another) three times on each page with Lighthouse's mobile default: a mid-range phone on a slow 4G connection, simulated. It keeps the reports, one per page and run, in the Lighthouse CI folder at the repository's root (ignored by git); it writes the median per page as web.lab.lcp, web.lab.cls, web.lab.tbt, web.lab.fcp, web.lab.speed_index (ms), web.lab.bytes and web.lab.script_bytes (B) and web.lab.score{category}, labelled app=website, page and device=mobile, and the worst page as web.lab.<metric>.max{app=website,device=mobile}. Total Blocking Time stands in for INP, which needs real interactions; its limit is not scaled, the runners are kept of one class. The website is built first (pnpm --filter @foligraph/website build).

Threshold: for the slowest page of the website on a phone, the median of three runs: LCP within 2500 ms, CLS at most 0.1, TBT within 200 ms. Measured on 2026-12-18 (/): LCP 2301 ms, CLS 0, TBT 0 ms, performance score 98.

Run it: node scripts/sensors/fe-lighthouse.mjs, or radical sense run, which keeps what it measures.
