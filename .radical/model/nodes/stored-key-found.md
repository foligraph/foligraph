---
id: "1dce5aa1-7f26-44cc-8470-ace84d8ec822"
type: "scenario"
label: "Stored key found"
given: "a .github/workflows/deploy.yml whose job publish signs in to AWS with secrets.AWS_ACCESS_KEY_ID and secrets.AWS_SECRET_ACCESS_KEY and publishes with NODE_AUTH_TOKEN from secrets.NPM_TOKEN"
then: "it names each stored credential, the missing role-to-assume and the missing id-token: write; and the content-repository template passes, giving id-token: write only to its jobs publish, remove-preview and collect-assets, each with a role to assume"
when: "the workflow check runs"
---
