---
id: "dcc9ae0e-cb6a-4d81-9d47-30d02a03be6f"
type: "scenario"
label: "Agent submits change via MCP"
given: "the MCP server on the local working copy"
then: "the branch \"change/agent-edit\" is pushed and a Review Request to main is opened, as from the Studio"
when: "an AI agent starts the Change \"agent-edit\", edits \"home\" and submits it for review"
---
