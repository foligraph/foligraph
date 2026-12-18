---
id: "374a0046-bb40-4ec0-bf27-42ee39ea6d96"
type: "scenario"
label: "Lab budget on each device"
given: "the website's home page with Lighthouse's mobile default, and the Studio's screens /, /changes/ and /changes/review/?name=spring-campaign with its desktop preset, each served as it is in use"
metrics: |
  web.lab.lcp.max{app=website,device=mobile} <= 2500 ms
  web.lab.cls.max{app=website,device=mobile} <= 0.1
  web.lab.tbt.max{app=website,device=mobile} <= 200 ms
  web.lab.lcp.max{app=studio,device=desktop} <= 2500 ms
  web.lab.cls.max{app=studio,device=desktop} <= 0.1
  web.lab.tbt.max{app=studio,device=desktop} <= 200 ms
then: "the slowest page of each app has an LCP within 2500 ms, a CLS of at most 0.1 and a TBT within 200 ms"
when: "fe-lighthouse runs Lighthouse three times on each and takes the medians"
---
