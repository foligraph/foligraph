---
id: "ff8af1bd-20b7-4715-9938-5de7ad5bff61"
type: "scenario"
label: "Saved entry is a commit"
gherkin: "And no database holds a copy of the Content Entry"
given: "the Change \"spring-campaign\" with its branch \"change/spring-campaign\""
then: "the git history of \"change/spring-campaign\" holds a commit that changes \"content/about/meta.json\""
when: "the editor saves the Content Entry \"about\""
---
