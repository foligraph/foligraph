---
id: "df64fd80-57d3-4c36-9432-8093fb151b6b"
type: "requirement"
label: "Studio through hosting API"
action: "read the repository, commit on change branches, open, merge and close review requests and merge main into a change through the hosting's API from the browser alone, without the Studio helper, installed git or a proxy"
ears_type: "event-driven"
rationale: "The user asked for the browser mode without the helper (\"ok add this mode\") and then for it to work through the API with a token, as radical.tools does, not through a git proxy (\"rework it onto the api without the proxy\")."
trigger: "the editor opens a GitHub or GitLab repository in the Studio with its address and a token"
---

When the editor opens a GitHub or GitLab repository in the Studio with its address and a token, the Studio shall read the repository, commit on change branches, open, merge and close review requests and merge main into a change through the hosting's API from the browser alone, without the Studio helper, installed git or a proxy.
