---
id: "53b9203b-a883-4373-996a-386495cf4c02"
type: "requirement"
label: "Supported framework versions"
action: "build the front ends only on majors of React, Next.js and Node.js under support on endoflife.date, moving off each at least 180 days before its end of support"
ears_type: "ubiquitous"
rationale: "A framework supports a major for a limited time; after it, security fixes stop (endoflife.date: Next.js 15 ends on 2027-01-31). The margin of 180 days, time to plan and test a major upgrade of both apps, is the model's decision in ADR \"Built with React\"."
---
