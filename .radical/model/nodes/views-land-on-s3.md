---
id: "4b363873-9fcd-446b-8976-1b9c6ceb7290"
type: "scenario"
label: "Views land on S3"
given: "the CLI built the views of main at its latest commit"
then: "the S3 bucket holds the variant files, the Fragments and the View Manifest of each Built View as static files under main's prefix"
when: "the Publication is uploaded"
---
