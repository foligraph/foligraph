---
id: "0ce0babc-2e26-40fd-a3e0-e263c1194f09"
type: "adr"
label: "A branch moves only from its tip"
alternatives: |
  1. Lock a change while one editor works on it: no conflicts, but a forgotten tab blocks everyone, and git hostings have no locks.
  2. Force-push the editor's commit (last writer wins): simple, and the other editor's work is lost.
  3. Merge on the server whenever two commits race: no refusal, but a merge nobody looked at may join edits that contradict each other.
concern: "data-consistency"
consequences: |
  • No lost update: of two commits from the same tip, the first lands and the second is refused with a conflict; both are kept (one in the hosting, one in the working copy).
  • The second editor has to update the change (merge its branch) and commit again; concurrent edits of different fields merge without asking.
  • On GitLab a tiny window remains between the tip check and the commit.
  • A rule over entries broken by two merges that are each valid is caught by the Check Run on main after the second, not prevented.
context: "Foligraph has no database: the store is git. An editor's save is a commit on the change's branch (change/<name>), made by the Studio helper with git in the working copy, or by the Studio's browser mode through the GitHub or GitLab API (remote-repo.ts, browser-git.ts); main changes only by merging a review request. The forces: two editors, or one editor in two tabs or on two machines, commit to the same change branch from the same tip, and the second write must not silently drop the first (a lost update); merging main into a change touches the same files on both sides, and an entry is one meta.json whose fields two people edit; rules that span entries (a relation to an entry that exists, a required relation, an asset that exists) cannot be checked on one file; and git hosting APIs differ: GitHub's ref update is a compare-and-swap, GitLab's commit API is not."
date: "2026-12-18"
decision: |
  A branch in the git hosting moves only forward from the tip the writer read; a writer whose branch moved on gets a conflict and loses nothing.
  - The helper pushes without --force: git refuses a push that is not a fast forward, and the helper reports it as 409 "push-failed" ("<branch> moved on in the git hosting: update the change and try again", git's message as detail); the editor's commit stays in the working copy.
  - Browser mode on GitHub makes the commit object, then PATCHes the branch's ref with force: false: GitHub moves it only if the commit follows its tip, else 422, reported as 409 "push-failed". On GitLab, whose commit API cannot be conditional on the tip, the branch's tip is read just before the commit and the commit is refused the same way when it moved (a window of one round trip remains). The edits stay in the browser's files.
  - Updating a change merges main into it field by field (packages/studio-helper/src/merge.ts): fields and relations changed on one side merge without asking, the same field changed on both sides is a field conflict the editor resolves in the Studio.
  - Rules over several entries are checked by `foligraph check` on every commit of a review request and on main (the Check Run), not by the write: main changes only through a reviewed merge that passed it.
  - No force push of a change branch except the GitLab merge of main, which rewrites the change as one commit on top of main after the editor resolved it.
status: "accepted"
---
