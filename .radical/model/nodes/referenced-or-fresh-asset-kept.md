---
id: "80d1f181-237e-4ca8-8969-9c3e4edaab12"
type: "scenario"
label: "Referenced or fresh asset kept"
given: "the Asset \"logo.svg\" is referenced only by \"content/home/meta.json\" on the branch \"change/rebrand\", and the Asset \"draft.png\" was uploaded within the grace period but is not yet committed"
then: "both \"logo.svg\" and \"draft.png\" stay in the object storage"
when: "the scheduled asset cleanup of the CLI runs in the CI pipeline"
---
