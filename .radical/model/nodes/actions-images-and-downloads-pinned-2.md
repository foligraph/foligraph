---
id: "b986706e-6191-478d-8094-4fb12efa50ec"
type: "fitness-fn"
label: "Actions, images and downloads pinned"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
scope: "atomic"
trigger: "pull-request"
---

scripts/check-workflows.mjs reads every workflow under .github/workflows and templates/github/workflows and fails on an action not pinned to a full 40-character commit SHA, on a SHA without its version in a comment (# vX.Y.Z), on a docker:// image without a sha256 digest, on a download piped into a shell and on a download not checked with sha256sum in the same step. It runs in the job checks of ci.yml on every pull request; the tests bound here run it on unpinned workflows and on this repository's. Renovate (helpers:pinGitHubActionDigests) proposes the new SHA and comment as a pull request.

Threshold: 0 actions not pinned by SHA with a version comment; 0 images without a digest; 0 downloads without a checksum.
