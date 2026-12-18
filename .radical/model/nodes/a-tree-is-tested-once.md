---
id: "977e8b82-0ec1-4192-8599-bf8ba2a10690"
type: "need"
label: "A tree is tested once"
kind: "stakeholder-note"
---

"add radical check to the pipeline too, and I do not want to test twice ... if it passed on the PR, you have to compare the git tree; if it is the same, then on main do not run the tests again" (the person's words, translated from Polish)

Found: radical check already ran in ci.yml as the job model, which the gate ci needs, so a pull request whose model check fails cannot be merged. (no requirement)

"use squash" (the person's words, translated from Polish), said of merging the pull request.

"add squash to the pipeline too" (the person's words, translated from Polish)

Said on 2026-12-18, after main was protected so that it changes only through pull requests whose gate ci passed.
