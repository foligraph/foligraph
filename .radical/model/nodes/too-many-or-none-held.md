---
id: "0cf29622-f363-4d9e-be1c-4555790710fe"
type: "scenario"
label: "Too many or none held"
given: "a \"Site\" holds exactly one \"Layout\", one site has two layouts and another has none"
then: "it reports an error for each of the two sites and changes neither"
when: "the Check Run validates the content"
---
