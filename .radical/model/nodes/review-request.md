---
id: "32650b76-084e-4a1c-8a61-29ac8cd132f2"
type: "mockup"
label: "Review Request"
screen: "/changes/:name/review"
---

The pull/merge request of a Change, for non-technical editors, in three side-by-side status cards that mirror the review regions. Checks: Running / Green / Red, with each failure naming its entry and field and a Fix link. Approvals: the required reviewers and who has approved or is still awaited. Mergeability: Mergeable / Conflicted, with Resolve conflicts. Below the cards are the comments and the live preview link (when enabled), the list of changed entries, and Merge, disabled with the reason until checks are green, all approvals are given and there is no conflict. Errors from the git hosting (e.g. push denied) show as a banner.
