---
id: "0ccc40db-41e8-4365-b4d2-3a3c0eb35bcd"
type: "requirement"
label: "Only declared dependencies"
action: "let a workspace package import another workspace package only when its package.json declares it (as workspace:* in dependencies, devDependencies or peerDependencies), with 0 undeclared imports between packages, checked on every pull request by scripts/check-boundaries.mjs"
ears_type: "ubiquitous"
rationale: "Declaring each dependency makes it a decision visible in review, and an import its package.json does not declare works in the workspace by accident and breaks for whoever installs the published tarball (Building Evolutionary Architectures, ch. 2; pnpm, workspace protocol). 0 undeclared imports and workspace:* are the model's decision (ADR \"Declared dependencies only\")."
---
