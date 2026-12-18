---
id: "fe61ace8-ee1b-4b7f-98ff-55f117e9b256"
type: "need"
label: "Outages outside stay outside"
kind: "brief"
source: "Hub concern pack: Integration resilience"
---

Foligraph depends on systems it does not run: GitHub or GitLab, where the content repositories and their review requests live, S3, where Publications and assets are stored, and the static server applications read views from. They are slow or down at times, and their answers get lost on the way. Without decisions, one slow call leaves the Studio spinning, retries open a review request twice or pile onto a hosting that is already struggling, and editors see errors, or wait without end, or lose the edits they were saving.
