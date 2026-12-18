---
id: "b92f9378-fef7-450c-b5a0-7b0ca13fcda2"
type: "need"
label: "Dependencies stay current, pinned, used and licensed"
kind: "brief"
source: "Hub concern pack: Dependency hygiene"
---

Foligraph runs mostly on code we did not write (Next.js, React, the AWS SDK, ajv, the MCP SDK, Vitest, Playwright), and that code keeps changing upstream. Updates must arrive in small steps that a build can prove safe, instead of one upgrade a year that breaks everything at once; every build must install the versions that were tested; what is installed must be what the code uses, with nothing abandoned or forgotten in it; and every package must carry a licence we may ship under. The dependencies are installed by pnpm from the committed pnpm-lock.yaml, updates come from Renovate as configured in renovate.json, and the allowed licences are listed in scripts/license-policy.json. The security side of the same packages, known vulnerabilities, integrity and provenance, is decided by the Software supply chain concern.
