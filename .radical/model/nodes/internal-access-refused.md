---
id: "630ecc08-5a42-4398-b50d-5a89dafd6b07"
type: "scenario"
label: "Internal access refused"
given: "a package @ws/core whose \"exports\" publish \".\" and \"./node\", and a package @ws/cli that declares it"
then: "the boundary check reports both deep imports, while @ws/core and @ws/core/node pass, and finds no deep import among the packages of this repository"
when: "cli's source imports @ws/core/internal and its test imports ../../core/src/internal.js"
---
