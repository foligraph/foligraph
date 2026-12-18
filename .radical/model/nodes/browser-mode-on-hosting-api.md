---
id: "d7b96bc4-1b17-463b-80ea-9551143276bc"
type: "adr"
label: "Browser mode on hosting API"
consequences: "Nothing to install or run besides the page, and a fast start for large repositories. Only GitHub and GitLab; API rate limits apply; on GitLab a change's commits are squashed when main is merged in; uploads to an S3 bucket still need the helper. A first version on isomorphic-git with a CORS proxy (foligraph git-proxy) was dropped."
context: "The user asked for the mode without the helper, then whether the git proxy was needed, since radical.tools reaches GitHub from the browser with a token."
date: "2026-12-18"
decision: "The Studio's browser mode works through the GitHub and GitLab REST APIs (and GitHub's GraphQL for many files at once), which answer pages with CORS: no git in the browser, no CORS proxy. The files the Studio reads of a branch are downloaded once into the browser's storage (LightningFS in IndexedDB) with the blob id of each; edits are found by their blob id. A commit goes straight to the branch (GitHub: Git Data API, refused when the branch moved on; GitLab: one commit of all files). Merging main into a change is computed in the browser with the helper's field-level merge (merge.ts) over the three full trees; GitHub gets a merge commit, GitLab, whose API makes no merge commits, one commit on top of main with the branch moved by force. The code is the browser entry of @foligraph/studio-helper (BrowserGit), with the helper's semantics."
status: "accepted"
---

How the Studio works on a repository without the helper.
