---
id: "8a70bfbe-ae71-4c2b-b1e1-771a5ac32bdf"
type: "scenario"
label: "Affected versions listed"
given: "the CycloneDX SBOMs of @foligraph/core 0.1.0, 0.2.0 and 0.3.0, built with ajv 8.17.1, 8.20.0 and 8.21.0"
then: "0.1.0 with ajv@8.17.1 and 0.2.0 with ajv@8.20.0 are listed and 0.3.0 is not; each SBOM is CycloneDX 1.5 with every installed package, its purl and licence, and the dependency graph; and the SBOM of @foligraph/cli lists the workspace packages and libraries it installs, without vitest"
when: "an advisory reaches ajv below 8.21.0"
---
