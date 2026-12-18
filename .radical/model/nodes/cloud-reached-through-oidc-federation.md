---
id: "9e2f4061-b840-40a7-b52a-8edd73718854"
type: "adr"
label: "Cloud reached through OIDC federation"
alternatives: |
  1. An npm automation token and AWS keys in repository secrets: works anywhere, but a leaked token or key works from anywhere until rotated.
  2. Keys fetched from a secrets manager at run time: the manager still needs a credential, which OIDC is the way to avoid.
  3. id-token: write at the workflow level of the template: simpler, but every job, including those that run the site's build, could get a token.
concern: "ci-cd-pipeline"
consequences: |
  • Nothing long-lived to leak, rotate or revoke for publishing or for the sites' AWS access.
  • Each user of the template creates the GitHub OIDC provider and a role in their AWS account once; the trust policy is theirs to keep tight, and the check here cannot read it.
  • The npm trusted publisher of each package is set up once by a maintainer on npmjs.com; until then the first publish cannot happen.
  • A workflow run from a fork cannot ask for an id-token, so it cannot publish, which is the point.
context: "Two kinds of jobs reach something outside GitHub. The job publish of release.yml publishes the @foligraph packages to npm; and the content-repository template templates/github/workflows/foligraph.yml, which users copy into their own repositories, publishes their sites to S3, removes previews and collects assets on AWS. A long-lived npm token or AWS key in a secret is among the credentials most often stolen from pipelines: every workflow that may read it can, and once leaked it works from anywhere until someone rotates it. A template that asks for keys teaches every user to store them. The AWS accounts and the npm organisation are not in this repository, so their trust settings are configured by a person."
date: "2026-12-18"
decision: "Jobs reach npm and AWS through OpenID Connect and hold no stored key. The job publish of release.yml has permissions id-token: write and publishes with npm trusted publishing (npm publish --provenance, the package's trusted publisher set to this repository and release.yml), with no NPM_TOKEN or NODE_AUTH_TOKEN. In the template the workflow-level permissions are contents: read only, and only the jobs that call aws-actions/configure-aws-credentials (publish, remove-preview, collect-assets) get id-token: write; each passes role-to-assume from the repository variable AWS_ROLE_ARN, and the template documents the role's trust policy: audience sts.amazonaws.com and a subject of repo:<owner>/<repository>, never a wildcard owner. No workflow reads secrets.AWS_*, NPM_TOKEN or NODE_AUTH_TOKEN, nor passes aws-access-key-id or aws-secret-access-key; scripts/check-workflows.mjs refuses each in .github/workflows and templates/github/workflows on every pull request."
status: "accepted"
---
