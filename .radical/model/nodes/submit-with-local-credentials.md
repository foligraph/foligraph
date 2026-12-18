---
id: "5b27f9e0-061e-4b4b-91c7-5b487b37db9c"
type: "scenario"
label: "Submit with local credentials"
gherkin: "And the Studio never asked the editor for a password or token"
given: "the editor started \"<cms> studio\" in \"~/sites/acme-content\", whose remote on GitHub is reached over SSH, and is signed in to the gh CLI"
then: "the Studio helper pushes \"change/spring-campaign\" through the local git and opens the pull request with the gh CLI's token"
when: "they submit the Change \"spring-campaign\" for review in the Studio in the browser"
---
