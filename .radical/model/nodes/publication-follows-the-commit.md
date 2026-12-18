---
id: "f52890e3-24a8-48f9-9fd6-da3283ce80f5"
type: "adr"
label: "Publication follows the commit"
alternatives: |
  1. Publish the working copy as it is (as before): quicker to try, but it can publish edits that are never committed.
  2. Delete and rewrite the views in place: no history to store, and readers see a half-written Publication.
  3. Let the Studio publish a preview itself: faster previews, but two writers of the static server.
concern: "data-consistency"
consequences: |
  • A reader sees a whole Publication or the previous one, never a mix, and only content that was committed, reviewed and checked.
  • Readers see a merge once its publish job has run (ADR on publish duration: within 60 s for 10,000 entries).
  • Objects of earlier Publications stay on the server (history, rollback by moving the pointer); they cost storage.
  • Publishing a local working copy means committing first.
context: "What Foligraph tells others is its Publications: the views of a commit, written to a static server (S3 or a folder) for applications to read through @foligraph/sdk. One publication writes many files: content-addressed objects (variants, fragments, manifests), the Publication's record, and the prefix's pointer current.json. The forces: a publication that fails halfway must not leave readers with a mix of two Publications or with objects that are missing; views built from edits nobody committed would show content that git, the review and the Check Run never saw, and that the next publication silently takes back; a publication of main must follow every merge, and a failed one must be repeatable; and if anything but the publisher writes the static server, nobody knows which Publication is the truth."
date: "2026-12-18"
decision: |
  A Publication is built only from a commit and switched on in one write, after everything it needs is stored.
  - `foligraph publish` refuses a working copy whose content, model, views or configuration differ from the checked-out commit (uncommitted or untracked files), refuses a --commit that is not the checked-out one, and refuses a folder that is not a git working copy; it publishes HEAD and names the Publication by its commit.
  - It validates the commit first (no Publication of content that fails its checks), uploads the objects the store does not hold yet (content-addressed: an unchanged one is never uploaded again), then the record publications/<commit>.json and the deps, and last the pointer current.json in one write (a folder target writes it beside and renames it). If anything fails, the pointer is not touched: the previous Publication stays active and the same run can be repeated, giving the same objects.
  - In CI (templates/github/workflows) the publish job runs on every push to main (and to a change branch with live preview), in a concurrency group per branch that is never cancelled, so each merged commit is published in order.
  - Nothing else writes the pointer: the Studio, the helper and the MCP server never publish; only the CLI's store and the helper's asset upload talk to S3.
status: "accepted"
---
