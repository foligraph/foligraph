---
id: "66f2c308-9ebf-4d73-9b1a-3345cf373e56"
type: "scenario"
label: "Cache-Control per file and route"
given: "a Publication of the acme fixture to a recording store, and the helper with every GET route of its API table and a Studio build"
then: "objects and the Publication's record are \"public, max-age=31536000, immutable\", the deps \"no-store\", current.json \"no-cache\" and written last; every API route answers \"no-store\" but a stored asset \"private, max-age=31536000, immutable\"; _next/static files are immutable and pages \"no-cache\""
when: "each file is written and each route and page is requested"
---
