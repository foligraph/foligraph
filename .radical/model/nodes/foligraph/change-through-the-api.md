---
id: "6d2beeee-5d4d-4010-bf69-351a9b8536c3"
type: "scenario"
label: "Change through the API"
given: "the repository acme/content on GitHub (and on GitLab) and an editor's token"
then: "the files come through the API only, each edit is committed to change/spring, only the title is asked about, the rest comes from main, and main has the change afterwards"
when: "the editor opens it, starts the change \"spring\", edits entries, main changes the same title and another field, the editor merges main in, picks a title, sends for review and merges"
---

Given the repository acme/content on GitHub (and on GitLab) and an editor's token, when the editor opens it in the Studio, starts the change "spring", edits two entries, someone changes the same title and another field on main, the editor merges main in, picks a title, sends the change for review and merges it, then the files came through the API only, each edit was committed to change/spring in the git hosting, only the title was asked about, the other field and a file the Studio does not read came from main, GitHub got a merge commit and GitLab one commit on top of main, and main has the change afterwards.
