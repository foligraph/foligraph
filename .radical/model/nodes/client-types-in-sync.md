---
id: "129e3262-5c95-4070-8790-2b7bd974257f"
type: "fitness-fn"
label: "Client types in sync"
cadence: "triggered"
characteristic: "compatibility"
invocation: "automated"
measure: "rt-types-drift"
metrics: "types.drift == 0"
scope: "atomic"
trigger: "pull-request"
---

The TypeScript types `foligraph types` generates for the SDK fit what is published from the same commit. Sensor rt-types-drift: for each fixture it generates the types with the CLI, plans the Publication with the core, and compiles (TypeScript, strict) one probe per view variant that assigns the published document to Views[view]["document"] and the variant's name to Views[view]["variants"]. types.drift = probes that do not compile + content types (not abstract), relation types and views the generated file does not name.
