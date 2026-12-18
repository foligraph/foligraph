---
id: "6685b5f1-d49d-4b17-a17b-70596d4df7fa"
type: "scenario"
label: "View previewed on branch"
gherkin: "And when the user adds the variant \"list\" and fragments by subtree, the preview lists the variant and the Fragments \"about\" and \"blog\""
given: "the Studio opened on the working copy on the Change \"home-view\", where \"blog/post-1\" has the title \"Spring sale\""
then: "the denormalized JSON tree of \"home\" on \"change/home-view\" is shown, with \"blog/post-1\" titled \"Spring sale\""
when: "the person sees the view \"home\", which follows what home contains, as data"
---
