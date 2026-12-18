---
id: "9cfab6c8-b47b-425e-8550-acb5a8ddf317"
type: "fitness-fn"
label: "Tests stay on loopback and few are end-to-end"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
measure: "repo-tests"
metrics: |
  tests.failed == 0
  tests.e2e.share <= 15 %
scope: "holistic"
trigger: "pull-request"
---

The setup file scripts/vitest/loopback-only.ts (test.setupFiles of vitest.config.ts) refuses every connection a Vitest test opens to a host other than loopback, so such a test fails; the tests bound here prove that it refuses and that loopback servers still answer. The sensor repo-tests runs the Vitest suite, counts its tests and its failures, and lists the Playwright tests of every app with a playwright.config.ts (apps/studio, apps/website) without running them.

Threshold: 0 failing Vitest tests (a test reaching past loopback fails); end-to-end tests at most 15 % of all tests.
