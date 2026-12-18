---
id: "2dfbb02d-8eb3-4bc6-b8d0-be836d7fb888"
type: "process"
label: "Deliver a content change"
children: "sequence"
order: 1
---

GitOps for content: an editor (in the Studio, or an AI agent through the MCP server) starts a Change on its own branch, edits Content Entries and uploads Assets as commits on it, submits it as a Review Request, which runs CI checks, branch preview and required approvals at once, and ends it by merging it to main (which publishes the views) or by discarding it.
