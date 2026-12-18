---
id: "a0ea58cf-60c6-4cae-ab67-a6c38d2ba49c"
type: "scenario"
label: "SDK fetches chosen fragments"
gherkin: |
  And it assembles the tree of "about" and "blog" on the client
  But it fetches none of the other 3 Fragments
given: "the Built View \"home\" stored as 5 Fragments"
then: "the SDK fetches the View Manifest and then the 2 chosen Fragments in parallel, 3 requests in all (1+N with N = 2)"
when: "the client application asks the SDK for the subtrees \"about\" and \"blog\" only"
---
