---
id: "b25fd3e6-3ca8-4dca-96f9-e872c3c675c8"
type: "fitness-fn"
label: "SBOM of every released version"
cadence: "triggered"
characteristic: "security"
invocation: "automated"
scope: "atomic"
trigger: "release"
---

The job pack of release.yml runs node scripts/pack.mjs release-artifacts, which writes beside each tarball a CycloneDX 1.5 SBOM of the package (scripts/sbom.mjs, from pnpm list --prod --json --depth Infinity: every installed package with its purl and licence, and the dependency graph); the job publish attaches each SBOM to the package's GitHub release with gh release upload. affectedReleases in scripts/sbom.mjs answers which released versions an advisory reaches from those files alone. The tests bound here check the SBOM's shape, the answer, and the SBOM of @foligraph/cli in this repository. That each real release carries its SBOM is seen only once release.yml has run on GitHub.

Threshold: every released version of every @foligraph package has a CycloneDX SBOM attached to its release; an advisory's reach is listed without rebuilding anything.
