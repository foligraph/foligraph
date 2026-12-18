---
id: "ecbd3a84-b7f6-4bf5-b418-cd4cfd9d38b1"
type: "scenario"
label: "Unmigrated content blocks merge"
given: "a Change removes the Field \"legacyId\" of the Content Type \"Page\", and the editor declined the proposed migration, so the Content Entry \"home/about\" still holds \"legacyId\""
then: "the Check Run fails naming \"home/about\" and the Field \"legacyId\", and the merge is blocked"
when: "the CI pipeline runs the CLI checks on its Review Request"
---
