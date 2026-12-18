---
id: "dcd47914-43c0-4f79-9846-81fafe9fe976"
type: "requirement"
label: "Schemas published with the code"
action: "publish the JSON Schemas of the content files with @foligraph/core (packages/core/schemas, listed in the package's files) exactly as the code makes them, keep the schemas of each release under packages/core/test/contract/<version>/ to compare changes with, and describe the published view format beside PUBLICATION_FORMAT in packages/core/src/publication.ts"
ears_type: "ubiquitous"
rationale: "The contract is what content repositories validate against and what every change is checked against; a published copy that is not what the code checks is worse than none (JSON Schema draft-07; Google AIP-180). Where it lives is the model's decision (ADR \"Additive changes, format version in the Publication\")."
---
