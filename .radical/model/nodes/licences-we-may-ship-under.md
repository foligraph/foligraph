---
id: "f53d6eed-ded3-46ac-ade8-5a1952bfc291"
type: "requirement"
label: "Licences we may ship under"
action: "build its packages, the Studio and the website only from production dependencies whose licence scripts/license-policy.json allows, or that a recorded exception of that file names with its reason, with 0 violations on every pull request (scripts/licenses.mjs over pnpm licenses list --json --prod)"
ears_type: "ubiquitous"
rationale: "Foligraph is published under MIT; a dependency whose licence forbids that is found at the worst time unless every pull request checks it (OpenSSF, Open Source Licensing; SPDX license expressions). 0 violations and pnpm licenses list --json --prod are the model's decision."
---
