---
id: "6c82e212-dd58-496d-a78d-47dc6b6a445f"
type: "requirement"
label: "Migrate content on metamodel change"
action: "detect the affected content entries and propose a migration of them (rename, default value or removal of the field) that the editor applies on the same branch, the CI check blocking the merge until the content matches the metamodel"
ears_type: "event-driven"
rationale: "A breaking metamodel change and the migration of the content it breaks travel together in one change, so main never holds content that does not match its metamodel."
trigger: "a change of the metamodel on a change's branch makes existing content entries no longer match it (e.g. a field removed or renamed, or a field's type changed)"
---
