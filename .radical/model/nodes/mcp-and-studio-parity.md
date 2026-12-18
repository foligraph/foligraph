---
id: "ca12f541-7dcc-4bba-b090-43d4dfdf249a"
type: "fitness-fn"
label: "MCP and Studio parity"
cadence: "triggered"
characteristic: "functional-suitability"
invocation: "automated"
measure: "rt-mcp-parity"
metrics: "mcp.operations.missing_vs_studio == 0"
scope: "holistic"
trigger: "release"
---

Every operation the Studio offers on content, the metamodel, view definitions and changes has an MCP tool, so agents can do what editors do. Sensor rt-mcp-parity reads the operations from the code: the edits exported by apps/studio/lib/studio/edits.ts and the Studio helper's API routes in packages/studio-helper/src/server.ts (its /api/fs routes are the transport of the edits), maps each to the MCP tools of packages/mcp-server/src/tools.ts that do it, and counts the operations with no tool, or not mapped at all.
