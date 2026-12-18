---
id: "f24405b5-b4cd-4bbf-ac7e-4acb950f35b9"
type: "scenario"
label: "Direct push refused"
given: "the rules of main on GitHub"
metrics: |
  ci.required-checks >= 1
  ci.required-reviews >= 1
then: "main requires at least 1 status check (the gate job ci) and at least 1 approving review, so a direct push is refused and a pull request cannot merge on its author's approval alone"
when: "radical sense github-actions reads them at night"
---
