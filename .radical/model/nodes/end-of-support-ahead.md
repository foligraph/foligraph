---
id: "9d2f7f5c-46f7-4403-9efc-7619df288a22"
type: "scenario"
label: "End of support ahead"
given: "Next.js 15, whose end of support on endoflife.date is 2027-01-31, and Next.js 16, whose end is 2027-10-22"
then: "it finds 44 days left for Next.js 15, within 180 days, and 308 days for Next.js 16"
when: "the version check runs on 2026-12-18"
---
