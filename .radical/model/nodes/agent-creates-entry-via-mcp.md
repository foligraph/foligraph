---
id: "06786d4a-77f7-46ce-926d-9cc1c9304c92"
type: "scenario"
label: "Agent creates entry via MCP"
given: "the MCP server started on the local working copy \"~/sites/acme-content\""
then: "the folder \"content/home/news\" with index.md and meta.json appears in the working copy, as when created in the Studio"
when: "an AI agent calls the MCP tool that creates the Content Entry \"news\" under \"home\""
---
