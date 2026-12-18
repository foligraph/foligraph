---
id: "6d05514a-a065-4b18-8140-27f7beb4bb6f"
type: "requirement"
label: "Collect orphaned assets"
action: "delete from the external object storage every asset that no content entry on any branch of the repository references, keeping the assets uploaded within the grace period configured for the repository"
ears_type: "event-driven"
rationale: "Assets of discarded changes would otherwise stay in the object storage for ever. The grace period is the model's decision: it keeps an asset that an editor has uploaded but not yet committed and pushed."
trigger: "the scheduled asset cleanup of the CLI runs in the CI pipeline"
---
