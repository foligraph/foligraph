---
id: "eb451603-f334-41e1-b021-6ca49c46419b"
type: "requirement"
label: "Few end-to-end, none online"
action: "keep at most 15% of its automated tests end-to-end (Playwright in apps/studio/e2e and apps/website/e2e) and the others Vitest unit and integration tests, and let no Vitest test connect to a host other than loopback (127.0.0.0/8, ::1, localhost): scripts/vitest/loopback-only.ts refuses the connection with ERR_TEST_NETWORK_REFUSED before anything is sent"
ears_type: "ubiquitous"
rationale: "Tests low in the pyramid are fast, precise about what broke and cheap to keep; high ones are slow and brittle, so few of them (Fowler, TestPyramid); a test that depends on a server on the internet fails when it does, not when the code breaks. The model decides the share of 15% (8.6% on 2026-12-18: 40 of 466 tests), loopback as 127.0.0.0/8, ::1 and localhost, and the error ERR_TEST_NETWORK_REFUSED."
---
