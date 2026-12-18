---
id: "6d1d6284-ae69-4992-948c-89f4d6ada33e"
type: "fitness-fn"
label: "Framework still supported"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
measure: "fe-framework-support"
metrics: |
  fe.framework.near_eol{app=website} <= 0
  fe.framework.near_eol{app=studio} <= 0
scope: "atomic"
trigger: "nightly"
---

Every night the fe-framework-support sensor looks up on endoflife.date (https://endoflife.date/api/<product>.json) the majors each front end is built with: react and nextjs as installed in apps/<app>/node_modules, and nodejs as the Node.js that runs the build. It writes the days left to each announced end of support as fe.framework.days_left{app,product,cycle} (d) and, per app, how many of them end within 180 days as fe.framework.near_eol{app}; a product or cycle endoflife.date does not list counts as near; with no network nothing is measured. How it reads endoflife.date is tested in scripts/test/frontend.test.ts.

Threshold: no major of React, Next.js or Node.js within 180 days of its end of support, for either app. On 2026-12-18 both apps moved from Next.js 15 (end 2027-01-31, 44 days away) to Next.js 16 (end 2027-10-22, 308 days away); React 19 has no end announced; Node.js 26 has 864 days left.

Run it: node scripts/sensors/fe-framework-support.mjs, or radical sense run, which keeps what it measures.
