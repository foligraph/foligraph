---
id: "add7ab1c-3dfc-41a0-8eca-8e54757cbd97"
type: "scenario"
label: "Coverage under the floor fails"
given: "a project under npx vitest run --coverage whose floor is 80% of lines and functions of src/math.ts"
then: "the run fails saying the coverage for lines does not meet the global threshold (80%), and passes once the tests call all 4"
when: "its tests call 2 of the 4 functions of src/math.ts"
---
