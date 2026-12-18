---
id: "7f99d7d2-bd02-4eee-b4db-4e9d9345dcb5"
type: "need"
label: "Parts change on their own"
kind: "brief"
source: "Hub concern pack: Module boundaries"
---

The code of Foligraph must stay easy to understand, test and change as it grows and as people come and go. That needs parts with clear boundaries: a change to one part should not ripple through the others, each part should be testable on its own, and the rules about what may depend on what should hold because the build checks them, not because everyone remembers them. The parts are the packages of the pnpm workspace (packages/core, packages/cli, packages/sdk, packages/studio-helper, packages/mcp-server, apps/studio, apps/website); each declares the packages it uses in its package.json and publishes its entry points in its "exports"; the rules run as node scripts/check-boundaries.mjs.
