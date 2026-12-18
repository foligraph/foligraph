---
id: "459ecf58-d763-4c0d-8e74-56db50485a2e"
type: "need"
label: "Changes are released with confidence"
kind: "brief"
source: "Hub concern pack: Test strategy"
---

Foligraph changes often, and every change must be releasable without fear: the tests have to catch a broken rule, a broken integration and a broken journey before users do, give that answer quickly enough that people wait for it, and give the same answer every time they run on the same code. A green build must mean something. The tests: Vitest unit and integration tests in packages/*/test, apps/*/test and scripts/test (npx vitest run), and Playwright end-to-end tests of the Studio and the website in apps/studio/e2e and apps/website/e2e; coverage is measured by npx vitest run --coverage over packages/*/src.
