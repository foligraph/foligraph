---
id: "a3a8a90d-8e37-4d39-b6f8-7f40d3404944"
type: "requirement"
label: "Cloud reached without stored keys"
action: "sign every workflow job that reaches npm or AWS in with a GitHub OIDC token, npm through trusted publishing and AWS through a role to assume, give id-token: write only to those jobs, and use no npm token or AWS key stored in a secret"
ears_type: "ubiquitous"
rationale: "Credentials issued for one job leave nothing to steal or rotate (GitHub Docs: OpenID Connect; npm Docs: trusted publishing). Trusted publishing, role-to-assume and id-token: write only where needed are the model's decision (ADR Cloud reached through OIDC federation). The trust policy of the AWS role (aud sts.amazonaws.com, the subject of one repository) lives in the content repository owner's AWS account, outside this repository."
---
