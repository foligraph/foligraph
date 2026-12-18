---
id: "e15a440b-e94b-4668-a255-db298da22f42"
type: "fitness-fn"
label: "SDK request count"
cadence: "triggered"
characteristic: "performance-efficiency"
invocation: "automated"
measure: "rt-sdk-requests"
metrics: |
  sdk.requests{read=variant} == 1
  sdk.requests.excess{read=selective} == 0
scope: "atomic"
trigger: "pull-request"
---

Reading a view never costs more requests than the selection needs: a variant is one request; a selective fetch is the manifest plus only the chosen fragments, fetched in parallel. Sensor rt-sdk-requests: the built SDK reads every variant and every selection (each subtree, all subtrees, all depths, each field group) of every fixture's planned Publication from a counting static server, each with a client that already holds the pointer. sdk.requests{read=variant} = the most requests one variant read cost; sdk.requests.excess{read=selective} = requests beyond 1 + the chosen fragments, summed.
