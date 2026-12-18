---
id: "31f36709-1bde-466f-94ff-cfd079db18f3"
type: "scenario"
label: "Publication switched atomically"
gherkin: "And until then every SDK read returns the content of the earlier commit"
given: "the Publication of main at an earlier commit is active and the CLI is uploading the Publication of the next commit"
then: "main's \"current\" pointer switches to the next commit in one step"
when: "the last file of the next commit is uploaded"
---
