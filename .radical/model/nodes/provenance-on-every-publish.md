---
id: "d9857fb5-3b18-497f-912e-6d9f2bde2d10"
type: "fitness-fn"
label: "Provenance on every publish"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
scope: "atomic"
trigger: "release"
---

Every package is published by the job publish of release.yml with npm publish --provenance, signed through GitHub's OIDC token (id-token: write) on a GitHub-hosted runner, so npm records which repository, workflow and commit built it. After publishing, the job verify installs the versions just published into an empty folder and runs npm audit signatures, which fails when a version's registry signature or provenance attestation does not verify. scripts/check-workflows.mjs refuses on every pull request a publish without --provenance, outside release.yml or from anything but the job pack's tarballs; the tests bound here check that. The verify job's result is seen only once release.yml publishes on GitHub.

Threshold: 0 published versions without a provenance attestation that npm audit signatures verifies; 0 publish steps without --provenance.
