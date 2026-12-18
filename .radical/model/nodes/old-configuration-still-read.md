---
id: "aee647ef-9e9f-40a2-8b13-ca7e7630f952"
type: "scenario"
label: "Old configuration still read"
---

Given a repository with cms.config.json and no foligraph.config.json, when Foligraph reads it, then its settings are used; given both files, foligraph.config.json wins.
