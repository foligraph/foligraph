---
id: "b9145d13-f3cd-4754-ad87-8152c7ac87d5"
type: "scenario"
label: "Discarded change stays closed"
given: "the Change \"spring-campaign\" was discarded, so its branch no longer exists"
then: "the Studio refuses, because the branch is gone"
when: "the editor tries to reopen its Review Request"
---
