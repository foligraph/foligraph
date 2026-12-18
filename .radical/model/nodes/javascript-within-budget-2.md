---
id: "6e737a2d-818a-4d5d-9bad-61ad81e0c97a"
type: "requirement"
label: "JavaScript within budget"
action: "keep the JavaScript each exported page loads on its first view, gzipped, within 150 KB for a page of the website and within 350 KB for a screen of the Studio, loading the rest on demand"
ears_type: "ubiquitous"
rationale: "JavaScript is the costliest byte on a phone: it is downloaded, parsed and run on the main thread (web.dev, Performance budgets 101). The budgets of 150 KB and 350 KB (1 KB = 1000 B, gzip level 9) are the model's decision in ADR \"Built with React\", set from what the exports load today with Next.js 16 (136.5 KB for the website, nearly all of it the framework's runtime, and 322.9 KB for the Studio's main screen) with room for a little more: the website is read on phones, the Studio is a workbench loaded once per working session on a computer."
---
