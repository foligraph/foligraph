---
id: "e06c4a21-6c27-4450-bc64-c7d9895cdabc"
type: "scenario"
label: "Committed binary rejected"
given: "the branch of a Change adds the file \"content/home/hero.jpg\" to git"
then: "the Check Run fails naming \"content/home/hero.jpg\" as a binary file that belongs in object storage"
when: "the CLI checks run on its Review Request"
---
