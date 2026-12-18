---
id: "5eb840ac-d87e-4e20-be73-1b3c0345a656"
type: "fitness-fn"
label: "JavaScript within budget"
cadence: "triggered"
characteristic: "performance-efficiency"
invocation: "automated"
measure: "fe-js-budget"
metrics: |
  fe.js.first_load.max{app=website} <= 150 KB
  fe.js.first_load.max{app=studio} <= 350 KB
scope: "atomic"
trigger: "pull-request"
---

The fe-js-budget sensor reads the static export of each front end (apps/website/out and apps/studio/out, built first with pnpm --filter @foligraph/<app> build; an app with no out/ is built by the sensor) and, for each exported page, adds up the JavaScript its HTML loads on the first view: every <script src>, but not the noModule polyfills a modern browser skips, each file gzipped at level 9 as a static host sends it. It writes fe.js.first_load{app,page} in bytes and the heaviest page of each app as fe.js.first_load.max{app}; the conditions judge them against the budgets of ADR "Built with React" (1 KB = 1000 B). How it counts is tested in scripts/test/frontend.test.ts.

Threshold: the heaviest page of the website at most 150 KB, the heaviest screen of the Studio at most 350 KB. Measured on 2026-12-18 with Next.js 16: website / 136.5 KB (102.7 KB with Next.js 15); Studio / 322.9 KB (298.1 KB with Next.js 15).

Run it: node scripts/sensors/fe-js-budget.mjs, or radical sense run, which keeps what it measures.
