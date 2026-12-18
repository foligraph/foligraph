---
id: "f28f8398-da0e-4467-ae19-dd545ce0d2ee"
type: "system"
label: "Foligraph"
---

Foligraph (foligraph.com): open-source, git-based headless CMS with no server-side API. Content lives as Markdown + JSON folders in git, and changes go through branches and reviewed pull/merge requests. The CLI in CI publishes denormalized views as static files, which client applications read through a lightweight SDK. The command is `foligraph`, the packages are `@foligraph/*`, and a content repository is set up in `foligraph.config.json` (or `cms.config.json`, the name from before).
