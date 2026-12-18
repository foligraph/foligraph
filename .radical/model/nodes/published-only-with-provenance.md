---
id: "99d7dd78-85c6-4069-9898-8c1fd5826681"
type: "requirement"
label: "Published only with provenance"
action: "fail the workflow check of the pull request that brings it in, so it cannot merge"
ears_type: "unwanted-behaviour"
rationale: "npm provenance, signed through GitHub's OIDC token by the hosted runner, ties a published version to the commit and the workflow run that built it, and npm audit signatures verifies it (SLSA v1.0 Build L2; npm Docs: generating provenance statements). Provenance, release.yml and the job pack are the model's decision (ADR Signed provenance verified on publish)."
unwanted_condition: "a workflow would publish a package to npm without --provenance, outside release.yml, or from anything but the tarballs the job pack made"
---
