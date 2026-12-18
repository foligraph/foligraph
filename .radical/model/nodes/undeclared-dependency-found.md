---
id: "0aec65a3-be3f-48f4-a6c3-1d4b9ef465be"
type: "scenario"
label: "Undeclared dependency found"
given: "a workspace whose package @ws/ordering declares only @ws/catalog in its package.json"
then: "the boundary check reports the undeclared dependency, naming packages/ordering/src/index.ts, @ws/ordering and @ws/billing, and finds no undeclared dependency among the packages of this repository"
when: "packages/ordering/src/index.ts imports @ws/billing as well"
---
