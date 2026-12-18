---
id: "35462476-576c-416e-9eaf-39a5e6eb0fc5"
type: "requirement"
label: "Coverage does not fall"
action: "measure the coverage of packages/*/src by the Vitest tests on every pull request with npx vitest run --coverage, and fail the run when lines fall below 84%, statements below 81%, functions below 85% or branches below 71%"
ears_type: "ubiquitous"
rationale: "A floor keeps coverage from falling without demanding that old code be covered first (Fowler, TestCoverage; ISO/IEC 25010 testability). The floors 84%, 81%, 85% and 71% are the model's decision: just under what the code met on 2026-12-18 as vitest 5 counts it (85.1% of lines, 81.9% of statements, 85.1% of functions, 71.5% of branches), raised as coverage rises and never lowered. They were set once more that day because vitest 5 counts coverage differently from vitest 2 (84.9%, 85.4%, 89.8% and 80.9% of the same code). Coverage of new code alone needs each line's git history, which the repository does not have yet."
---
