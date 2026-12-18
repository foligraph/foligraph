---
id: "724040a3-975c-49bd-8bf9-f1a97443aaea"
type: "step"
label: "Approve the Review Request"
children: "sequence"
condition: "for each required reviewer of the repository"
order: 4
repeat: "1..n"
---

A required reviewer approves the Review Request in the git hosting (GitHub or GitLab); reviews and comments show in the Studio.
