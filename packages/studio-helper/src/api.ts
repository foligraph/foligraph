/**
 * The HTTP contract between the Studio (browser) and the Studio helper
 * (local process started by "foligraph studio"). The helper listens on loopback
 * only and serves the Studio's static build at "/" and this API at "/api".
 *
 * Every /api request must carry the header `x-foligraph-token` with the session
 * token the helper prints in the Studio's URL (`/#token=<token>`); the helper
 * also refuses a Host header other than localhost / 127.0.0.1 / [::1]
 * (DNS rebinding). Errors are JSON `ApiError` with a 4xx/5xx status.
 *
 * Paths in /api/fs are repository-relative POSIX paths.
 *
 *   GET    /api/session                         -> Session
 *   GET    /api/fs/list?path=                   -> DirEntry[]           (core's DirEntry)
 *   GET    /api/fs/read?path=                   -> text/plain body
 *   GET    /api/fs/exists?path=                 -> { exists: boolean }
 *   GET    /api/fs/snapshot?path=               -> FsSnapshot           (a folder tree in one request)
 *   PUT    /api/fs/write?path=   (text body)    -> { ok: true }
 *   POST   /api/fs/mkdir?path=                  -> { ok: true }
 *   DELETE /api/fs/remove?path=                 -> { ok: true }
 *
 *   GET    /api/changes                         -> ChangeSummary[]
 *   POST   /api/changes            StartChange  -> ChangeSummary        (branch change/<name> from main, checked out)
 *   POST   /api/changes/checkout   { branch }   -> Session              (switch to main or a change branch)
 *   POST   /api/commit             CommitRequest-> CommitResult         (commit the working copy's changes and push)
 *   POST   /api/changes/:name/submit  SubmitRequest -> ReviewRequest    (push + open the pull/merge request)
 *   GET    /api/changes/:name/review            -> ReviewRequest | null
 *   POST   /api/changes/:name/merge             -> ReviewRequest        (merge in the git hosting, delete the branch)
 *   POST   /api/changes/:name/discard           -> { ok: true }         (close RR, delete branch)
 *   POST   /api/changes/:name/reopen            -> ReviewRequest        (refused if the branch is gone)
 *   POST   /api/changes/:name/update            -> CommitResult         (merge main into the branch; conflicts reported)
 *   GET    /api/changes/:name/files?at=base|head -> ChangeFiles         (as git has them: where the change left main, or the change itself)
 *   GET    /api/changes/:name/conflicts         -> Conflict[]
 *   POST   /api/changes/:name/resolve  ResolveRequest -> CommitResult   (write the picked values and commit the merge)
 *
 *   POST   /api/assets?name=<file name>  (binary body, Content-Type of the file) -> AssetUploaded
 *   GET    /api/assets/:key                     -> the asset's bytes    (key: its content-hash key)
 */

export interface ApiError {
  error: string;
  /** Machine-readable code, e.g. "push-denied", "branch-gone", "no-token", "conflict". */
  code?: string;
  /** The git hosting's or git's own message, shown to the editor as is. */
  detail?: string;
  /** For a temporary refusal (the git hosting is not answering): seconds after which to try again. */
  retryAfter?: number;
}

export type HostingKind = 'github' | 'gitlab';

/** A folder tree: each folder's listing and the text of each .json / .md file, by repository path. */
export interface FsSnapshot {
  dirs: Record<string, { name: string; kind: 'file' | 'directory' }[]>;
  files: Record<string, string>;
}

/** The configuration, the metamodel, the views and the content of a change, or of the version it began from. */
export interface ChangeFiles {
  /** The text of each file, by repository path. */
  files: Record<string, string>;
  /** The other files that differ between the two: pictures, code, the configuration itself. */
  other: string[];
}

export interface Session {
  /** Absolute path of the working copy (for display only). */
  root: string;
  /** The checked-out branch. */
  branch: string;
  mainBranch: string;
  /** The change branch prefix, "change/" by default. */
  branchPrefix: string;
  hosting: { kind: HostingKind; owner: string; repo: string; host: string } | null;
  /** A token for the hosting API was found (gh/glab CLI or environment). */
  hostingToken: boolean;
  /** foligraph.config.json names an asset store and AWS credentials resolve. */
  assets: boolean;
  /** Uncommitted changes in the working copy. */
  dirty: boolean;
}

export type ChangeState = 'draft' | 'in-review' | 'closed' | 'merged';

export interface ChangeSummary {
  name: string;
  branch: string;
  state: ChangeState;
  /** Local branch exists. */
  local: boolean;
  /** Commits ahead of main. */
  ahead: number;
  reviewRequest?: { number: number; url: string; state: 'open' | 'closed' | 'merged' };
}

export interface StartChange {
  name: string;
}

export interface CommitRequest {
  message: string;
  /** Only these repository paths; omitted = every change in the working copy. */
  paths?: string[];
  /** Push after the commit (default true). */
  push?: boolean;
}

export interface CommitResult {
  commit: string | null;
  pushed: boolean;
  /** Set when the operation stopped on conflicts. */
  conflicts?: Conflict[];
}

export interface SubmitRequest {
  title: string;
  body?: string;
}

export interface Review {
  author: string;
  state: 'approved' | 'changes-requested' | 'commented' | 'pending';
  submittedAt?: string;
}

export interface Comment {
  author: string;
  body: string;
  createdAt: string;
  /** File and line, for comments on the diff. */
  path?: string;
}

export interface Check {
  name: string;
  status: 'queued' | 'in-progress' | 'success' | 'failure' | 'neutral' | 'skipped';
  url?: string;
  /** Findings of the Foligraph Check Run, if the CLI attached them (entry / field / message). */
  findings?: { entry?: string; field?: string; message: string }[];
}

export interface ReviewRequest {
  number: number;
  url: string;
  title: string;
  state: 'open' | 'closed' | 'merged';
  /** Approvals still missing (required reviewers or code owners who have not approved). */
  missingApprovals: string[];
  reviews: Review[];
  comments: Comment[];
  checks: Check[];
  mergeable: 'clean' | 'conflicts' | 'blocked' | 'unknown';
}

export interface Conflict {
  /** Content entry path ("" for a non-content file). */
  entry: string;
  /** Field name, "body" for index.md, or "" for a whole file. */
  field: string;
  file: string;
  ours: unknown;
  theirs: unknown;
}

export interface ResolveRequest {
  resolutions: { file: string; field: string; value: unknown }[];
}

export interface AssetUploaded {
  /** The content-hash key to write into the asset field. */
  key: string;
  size: number;
  contentType: string;
  /** The object was already stored (same content). */
  existed: boolean;
}
