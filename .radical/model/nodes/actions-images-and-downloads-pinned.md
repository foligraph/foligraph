---
id: "43c6c198-5b33-4a02-8512-0a95dc01aa4c"
type: "requirement"
label: "Actions, images and downloads pinned"
action: "pin every action in .github/workflows and templates/github/workflows to a full commit SHA with its version in a comment, every docker:// image to a sha256 digest and every download to a sha256 checksum verified in the same step, and take updates to them only through Renovate pull requests"
ears_type: "ubiquitous"
rationale: "A tag or version range can be moved by whoever controls it; a hash cannot (OpenSSF Scorecard Pinned-Dependencies; SLSA v1.0 threats, dependency threats). The version comment and Renovate are the model's decision (ADR Vulnerable dependencies blocked)."
---
