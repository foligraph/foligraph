---
id: "7fadf90e-c49d-4372-975f-d4e1e251568a"
type: "fitness-fn"
label: "Only React"
cadence: "triggered"
characteristic: "maintainability"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

A Vitest test (scripts/test/frontend.test.ts, "only React") reads every package.json of the repository outside node_modules and build output (the root, apps/studio, apps/website, packages/*) and fails when one declares, in dependencies, devDependencies, peerDependencies or optionalDependencies, the package of another UI framework: @angular/core, vue, nuxt, svelte, @sveltejs/kit, preact, solid-js, lit, @builder.io/qwik or ember-source (OTHER_UI_FRAMEWORKS in scripts/sensors/fe-lib.mjs). A second framework then arrives only with a decision record that supersedes "Built with React" and a change to that list. A second test holds both apps to react and react-dom 19 and next 16, as decided.

Threshold: 0 package.json files of the repository declare another UI framework; both apps declare React 19 and Next.js 16.
