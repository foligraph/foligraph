---
id: "72f22c62-a430-49ad-bc1f-8769f98fd228"
type: "scenario"
label: "Second framework refused"
given: "a package.json that declares vue and @sveltejs/kit beside react, and the package.json files of the repository"
then: "it names vue and @sveltejs/kit in the first, and no other UI framework than React in any package.json of the repository"
when: "the framework check reads them"
---
