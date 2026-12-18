---
id: "3bc3bdd7-4f86-4642-89c2-52dbb6ae6435"
type: "requirement"
label: "Packed once, published as packed"
action: "pack every package once, in the job pack of release.yml, and publish those tarballs, and only from release.yml, in its job publish, which takes them from the job pack and builds, installs and checks out nothing"
ears_type: "event-driven"
rationale: "A rebuild between the test and the publish may ship something other than what was tested, through a moved dependency or tool (Humble, Farley: Continuous Delivery, only build your binaries once). That no other workflow publishes is the model's decision (ADR Pipeline as code)."
trigger: "a push to main releases new versions"
---
