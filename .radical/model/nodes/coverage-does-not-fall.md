---
id: "775d2ab9-f6a2-47a0-b96e-3de37d8fe36b"
type: "fitness-fn"
label: "Coverage does not fall"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
measure: "repo-tests"
metrics: |
  coverage.lines >= 84 %
  coverage.statements >= 81 %
  coverage.functions >= 85 %
  coverage.branches >= 71 %
scope: "holistic"
trigger: "pull-request"
---

Every pull request runs npx vitest run --coverage in CI's test job; vitest.config.ts measures the coverage of packages/*/src with @vitest/coverage-v8 and fails the run when it falls below the floors (coverage.thresholds). The sensor repo-tests runs the same and reads its summary. A test bound here proves on a small project that a run whose tests leave the code under the floor fails. Coverage of new code alone waits for git history.

Threshold: lines at least 84 %, statements at least 81 %, functions at least 85 %, branches at least 71 %, over packages/*/src, as vitest 5 counts them; the floors are raised, never lowered. They were set once more on 2026-12-18, when the move from vitest 2 to vitest 5 changed how coverage is counted: the same code and tests went from 84.9 % of lines, 85.4 % of statements, 89.8 % of functions and 80.9 % of branches to 85.1 %, 81.9 %, 85.1 % and 71.5 %.
