---
id: "e06da952-bda3-4704-a9f0-7f223078e241"
type: "need"
label: "Studio without helper"
kind: "brief"
---

The user's words, translated from Polish, and the questions asked with their answers.

Context: after the question "what does isomorrphic-git give?" the assistant described a browser Studio mode: clone from GitHub/GitLab into the browser, edit, commit, push change branches and open pull requests through the hosting API with a token, through a small CORS proxy, without the local helper and without installed git.

User: "ok add this mode"

User, while it was being built (with the proxy): "is the gitproxy necessary? .... in radical.tools I connect to github from the browser with the help of a token"

Assistant: No. The proxy is only needed for git's own protocol, which github.com serves without CORS; the GitHub and GitLab APIs answer pages directly, so everything can be done with the token alone: reading the files through the API, commits through the Git Data API (GitHub) or one multi-file commit (GitLab), the field-level merge in the browser, pull requests as now. Limits: GitHub and GitLab only, edits before a commit kept in the browser (IndexedDB), API rate limits. Asked: "Rework the browser mode onto the GitHub/GitLab API without the proxy?"

User: "rework it onto the api without the proxy"
