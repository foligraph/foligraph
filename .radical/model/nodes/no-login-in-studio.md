---
id: "e47f2f7c-bb5a-4355-ab84-4c7ea2007d04"
type: "scenario"
label: "No login in Studio"
gherkin: "And pushing a Change uses the user's own git credentials for the git hosting"
given: "a user with a local clone of the content repository"
then: "the Studio asks for no login"
when: "they open the Studio on it"
---
