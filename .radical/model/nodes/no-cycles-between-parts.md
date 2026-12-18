---
id: "301586e0-bd52-4351-bdc8-95f7facf6cce"
type: "requirement"
label: "No cycles between parts"
action: "keep the dependencies between its workspace packages, declared in package.json or made by an import, free of cycles, with 0 cycles, checked on every pull request by scripts/check-boundaries.mjs"
ears_type: "ubiquitous"
rationale: "Packages in a cycle can only be understood, built, tested and released together, which makes them one package; pnpm cannot even order their builds (Martin, Clean Architecture: the Acyclic Dependencies Principle; ISO/IEC 25010 modularity). 0 cycles is the model's decision (ADR \"Declared dependencies only\")."
---
