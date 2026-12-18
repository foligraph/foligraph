---
id: "37fe708b-6b5b-4926-b2a9-ac0cd4bb3c98"
type: "scenario"
label: "Drifted lockfile fails"
given: "a workspace whose packages/app/package.json asks for left-pad ^2.0.0 while its pnpm-lock.yaml holds ^1.3.0"
then: "the check fails naming packages/app, left-pad, ^2.0.0 and ^1.3.0, fails too when there is no pnpm-lock.yaml, and the workflow check refuses the install; the pnpm-lock.yaml of this repository matches every package.json"
when: "the lockfile check runs, or a workflow runs pnpm install without --frozen-lockfile"
---
