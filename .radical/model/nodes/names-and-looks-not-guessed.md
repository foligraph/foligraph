---
id: "c30f9b02-df82-4219-987e-dc89a1c035f2"
type: "fitness-fn"
label: "Names and looks not guessed"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

The Studio names an entry by the field with the role title whatever that field is called, puts parts side by side only where the metamodel says so, and the metamodel has no place for how content looks.

Threshold: 0 names taken from a field without the role, 0 parts side by side without "arrange", 0 properties of looks accepted by the content type schema

Tool: Vitest (apps/studio/test/studio.test.ts, packages/core/test/roles.test.ts)
