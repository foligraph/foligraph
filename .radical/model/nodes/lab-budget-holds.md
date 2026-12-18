---
id: "5b9eb820-84d3-4e1f-975b-4e1e8a2f1709"
type: "requirement"
label: "Lab budget holds"
action: "keep the slowest page of the website on a phone, and the slowest main screen of the Studio on a desktop, in the median of three Lighthouse runs, within a Largest Contentful Paint of 2500 ms, a Cumulative Layout Shift of 0.1 and a Total Blocking Time of 200 ms"
ears_type: "event-driven"
rationale: "2500 ms, 0.1 and 200 ms are web.dev's thresholds of a \"good\" experience (Web Vitals: LCP 2.5 s, INP 200 ms, CLS 0.1); Total Blocking Time is the lab's stand-in for INP, which needs real interactions. Judging the website on a phone and the Studio on a desktop, with three runs and their median, is the model's decision in ADR \"Pages held to the Core Web Vitals\": the lab catches a regression in the pull request that causes it, and Foligraph has no field data yet."
trigger: "a pull request changes a front end"
---
