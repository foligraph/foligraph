---
id: "10612d4d-0fe9-4fe1-bbc5-c5f3c284d740"
type: "adr"
label: "Outside outages fail fast"
alternatives: |
  1. Go on with less: show the last known review state from a cache while the hosting is down: more available, but stale and more code.
  2. Queue commits in the browser and push them later: nothing refused, but the editor does not know whether the change is saved in the hosting.
  3. No timeouts or retries (as before): simplest, until one slow GitHub call leaves the Studio spinning and a 502 fails a commit that a retry would have made.
concern: "integration-resilience"
consequences: |
  • An outage is short and visible: the Studio shows "GitHub is not answering" within 30 s at most, nothing in the git hosting is half changed, and no edit is lost.
  • The editor has to try again; the Studio does not queue commits for later.
  • A brief failure (a 502, a rate limit) is absorbed without the editor seeing it, at the cost of up to a few seconds.
  • Opening a review request is made idempotent by looking it up, not by an Idempotency-Key: GitHub and GitLab take none.
  • A GitLab commit whose answer is lost is not repeated; the next commit finds the branch moved (its own commit) and asks the editor to reload the change.
context: "Foligraph runs no server of its own, but it calls systems it does not run while an editor or an application waits: the GitHub and GitLab REST and GraphQL APIs (HostingApi in packages/studio-helper/src/hosting-api.ts, used by the helper's HostingClient and by the Studio's browser mode through remote-repo.ts and browser-git.ts: branches, trees, blobs, commits, ref updates, pull/merge requests), S3 (the CLI's S3Store in packages/cli/src/store.ts for `foligraph publish`, the helper's AssetUploader in assets.ts for uploads), and, for applications, the static server of the published views that @foligraph/sdk reads. The forces: these are slow or down at times, and a call without a timeout leaves the Studio spinning; most failures are brief (a 502 from GitHub, a 429 of the rate limit), so a retry often succeeds, but a retry at once by every tab and every CI run piles onto a hosting that is already struggling; a timeout does not say whether the hosting did the work, so repeating a call that changes something can do it twice (two pull requests for one change, a GitLab commit applied twice); and the editor has to be told something true and useful while the hosting is down, and must not lose the edits."
date: "2026-12-18"
decision: |
  Every call to an outside system has a timeout and a bounded, jittered retry of transient failures; a call that changes something is repeated only where repeating it changes nothing more; when the system stays down the action is refused at once as temporary, with nothing half done.
  - Git hosting (HostingApi, HOSTING_RETRY): each attempt is aborted after 10,000 ms (AbortController); a network error, a timeout and the answers 408, 429, 500, 502, 503 and 504 (and a 403 of the rate limit) are transient and retried at most 3 times, waiting a random time below 250 ms doubled at each retry (cap 4,000 ms, full jitter) and at least what Retry-After asks; no retry starts that would end past the deadline of 30,000 ms for the whole call. Other 4xx are never retried. Retried by default: GET, HEAD, DELETE (a branch already gone is fine); marked safe to repeat: git blobs, trees and commits (objects no branch points at: a repeat leaves an unreachable copy), the GraphQL blob query, the ref update without force (moving a branch again to the same commit changes nothing), the state of a pull request. Not repeated: opening a pull/merge request (when its answer is lost or the hosting says it exists, the open request of the branch is looked up: one branch never gets two), merging, creating a branch, a GitLab commit.
  - When the attempts are spent the call fails with HelperError 503 "hosting-unavailable" ("GitHub is not answering: try again in a moment", the failure as detail, retryAfter); the helper answers it with Retry-After. A commit through the API moves the branch only by its last call, so a refused commit leaves the hosting as it was, and the edits stay in the working copy (local git or the browser's files) to be committed again.
  - S3: the AWS SDK's standard retries (exponential backoff with jitter), 4 attempts in all, a connection within 5,000 ms and an answer within 30,000 ms (S3_CLIENT_OPTIONS, the helper's S3Client); a publish that fails leaves the pointer of the previous Publication in place and can be run again (ADR "Publication follows the commit").
  - The SDK: each request is aborted after `timeout` (10,000 ms), network errors, timeouts, 429 and 5xx are retried `retries` (3) times with full jitter below `retryDelay` (200 ms) doubled, waiting what Retry-After asks unless it is longer than the timeout; then the application gets the error (RequestError, NotFoundError) and decides what to show.
  No circuit breaker: one editor makes a handful of calls, and the deadline already bounds the wait.
status: "accepted"
---
