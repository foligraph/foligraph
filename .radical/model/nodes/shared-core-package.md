---
id: "0cad21f7-ec1a-4c61-8035-722a3e0d51e9"
type: "requirement"
label: "Shared core package"
action: "implement the content file format, the validation and the view resolution once, in a core TypeScript package of one monorepo that the Studio, the CLI and the MCP server all use, and ship the client SDK as a separate, lightweight package that does not depend on it"
ears_type: "ubiquitous"
rationale: "One implementation means the Studio's preview, an agent's edit through the MCP server and the CLI's checks and build in CI cannot disagree; keeping the SDK apart keeps it within its size budget."
---
