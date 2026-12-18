---
id: "8f37b080-73bf-4241-9929-9837a5bd5801"
type: "requirement"
label: "Changes reviewed and protected"
action: "publish packages only from main, where every change is merged through a pull request approved by someone other than its author with the gate job ci passed, and refuse direct pushes to main"
ears_type: "ubiquitous"
rationale: "A build is only as trustworthy as the source it starts from; review and branch protection are the source half of the supply chain (OpenSSF Scorecard Branch-Protection, Code-Review; NIST SSDF PS.1). The rules of main are set on GitHub by a maintainer; the gate job ci and the one approval are the model's decision (ADR Pipeline as code)."
---
