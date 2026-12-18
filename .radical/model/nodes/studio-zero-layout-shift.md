---
id: "249ed3f0-abd8-434c-bf38-d6bdb82acd87"
type: "fitness-fn"
label: "Studio zero layout shift"
cadence: "triggered"
characteristic: "interaction-capability"
invocation: "automated"
measure: "fe-lighthouse"
metrics: "web.lab.cls.max{app=studio,device=desktop} == 0"
scope: "holistic"
trigger: "pull-request"
---

No Studio screen shifts its layout while it loads or while an editor works in it: placeholders keep the room of what arrives later. Two checks. The fe-lighthouse sensor measures the Cumulative Layout Shift of the Studio's main screens (/, /changes/, /changes/review/?name=spring-campaign) as they load, with Lighthouse's desktop preset, the median of three runs, as web.lab.cls.max{app=studio,device=desktop}. The end-to-end test bound to this fitness function opens a working copy of 10,000 entries, chooses an entry and observes layout-shift entries (PerformanceObserver, without recent input) for 2 seconds while its details load, and expects their sum to be 0.

Threshold: CLS 0 on every main screen as it loads, and 0 while the details of an entry load in a working copy of 10,000 entries. Measured on 2026-12-18: 0 on / and on the review request, 0.0067 on /changes/ (the column of actions of the list widens when the changes arrive and moves the row of main), so the condition fails until that is fixed; the 10,000-entry test passes.

Run it: node scripts/sensors/fe-lighthouse.mjs; npx --prefix apps/studio playwright test -c apps/studio.
