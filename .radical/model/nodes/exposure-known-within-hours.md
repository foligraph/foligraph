---
id: "66b07291-be27-4631-9844-1eb3a531b76f"
type: "requirement"
label: "Exposure known within hours"
action: "list every released version of the @foligraph packages that contains it from the CycloneDX SBOM attached to each release, without rebuilding any of them"
ears_type: "event-driven"
rationale: "The first question after a widespread vulnerability is where it runs; an SBOM per released version answers it from files alone (NIST SSDF PS.3.2; CycloneDX). CycloneDX and attaching the SBOM to each release are the model's decision (ADR Signed provenance verified on publish)."
trigger: "a new vulnerability advisory is published for a component"
---
