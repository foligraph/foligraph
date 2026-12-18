---
id: "51dbe5e9-9e79-41bc-ab38-a3ec7da7a4df"
type: "need"
label: "Callers not broken"
kind: "brief"
source: "Hub concern pack: API evolution"
---

Others build on Foligraph and release on their own schedule: applications read the published views with an SDK released months earlier, content repositories name the JSON Schemas of their files and run the CLI in their CI, and their people do not see our code. A renamed field, a new required property, a narrower type or a renamed file breaks them without warning; without a contract nobody can tell which change breaks what, and without notice and a release a user cannot plan the move off an old name. Foligraph also has to keep changing, so the rules must make safe changes cheap and unsafe ones visible.
