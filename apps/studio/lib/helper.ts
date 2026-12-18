/**
 * Typed client of the Studio helper's HTTP API (the contract is
 * packages/studio-helper/src/api.ts; the types below mirror it, so the
 * helper's Node code stays out of the page; the browser git mode, lib/gitweb.ts,
 * uses only the package's browser entry).
 *
 * Every request carries the session token (from "#token=..." in the URL)
 * in the x-foligraph-token header. Errors come back as ApiError JSON and are
 * thrown as HelperError, keeping the git hosting's message ("detail") as is.
 */
import type { DirEntry } from '@foligraph/core';

// ---------- contract types (mirror of packages/studio-helper/src/api.ts) ----------

export interface ApiError {
  error: string;
  code?: string;
  detail?: string;
}

export type HostingKind = 'github' | 'gitlab';

export interface Session {
  root: string;
  branch: string;
  mainBranch: string;
  branchPrefix: string;
  hosting: { kind: HostingKind; owner: string; repo: string; host: string } | null;
  hostingToken: boolean;
  assets: boolean;
  dirty: boolean;
}

export type ChangeState = 'draft' | 'in-review' | 'closed' | 'merged';

export interface ChangeSummary {
  name: string;
  branch: string;
  state: ChangeState;
  local: boolean;
  ahead: number;
  reviewRequest?: { number: number; url: string; state: 'open' | 'closed' | 'merged' };
}

/** What the Studio reads of a change, or of the version it began from, and the other files that differ. */
export interface ChangeFiles {
  files: Record<string, string>;
  other: string[];
}

export interface StartChange {
  name: string;
}

export interface CommitRequest {
  message: string;
  paths?: string[];
  push?: boolean;
}

export interface CommitResult {
  commit: string | null;
  pushed: boolean;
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
  path?: string;
}

export interface Check {
  name: string;
  status: 'queued' | 'in-progress' | 'success' | 'failure' | 'neutral' | 'skipped';
  url?: string;
  findings?: { entry?: string; field?: string; message: string }[];
}

export interface ReviewRequest {
  number: number;
  url: string;
  title: string;
  state: 'open' | 'closed' | 'merged';
  missingApprovals: string[];
  reviews: Review[];
  comments: Comment[];
  checks: Check[];
  mergeable: 'clean' | 'conflicts' | 'blocked' | 'unknown';
}

export interface Conflict {
  entry: string;
  field: string;
  file: string;
  ours: unknown;
  theirs: unknown;
}

export interface ResolveRequest {
  resolutions: { file: string; field: string; value: unknown }[];
}

export interface AssetUploaded {
  key: string;
  size: number;
  contentType: string;
  existed: boolean;
}

// ---------- errors ----------

export class HelperError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly detail?: string;
  constructor(status: number, body: ApiError) {
    super(body.error || `The Studio helper answered ${status}`);
    this.name = 'HelperError';
    this.status = status;
    if (body.code !== undefined) this.code = body.code;
    if (body.detail !== undefined) this.detail = body.detail;
  }
}

/** The git and review operations of the helper (also implemented by the demo helper and the browser git mode). */
export interface HelperApi {
  readonly kind: 'http' | 'demo' | 'git';
  session(): Promise<Session>;
  listChanges(): Promise<ChangeSummary[]>;
  startChange(req: StartChange): Promise<ChangeSummary>;
  checkout(branch: string): Promise<Session>;
  commit(req: CommitRequest): Promise<CommitResult>;
  submit(name: string, req: SubmitRequest): Promise<ReviewRequest>;
  review(name: string): Promise<ReviewRequest | null>;
  merge(name: string): Promise<ReviewRequest>;
  discard(name: string): Promise<{ ok: true }>;
  reopen(name: string): Promise<ReviewRequest>;
  update(name: string): Promise<CommitResult>;
  /** The files of a change, or of the version it left main at; the working copy is not touched. */
  changeFiles(name: string, at: 'base' | 'head'): Promise<ChangeFiles>;
  conflicts(name: string): Promise<Conflict[]>;
  resolve(name: string, req: ResolveRequest): Promise<CommitResult>;
  uploadAsset(file: File): Promise<AssetUploaded>;
  /** A stored asset's bytes. */
  readAsset(key: string): Promise<ArrayBuffer>;
}

// ---------- HTTP client ----------

const TOKEN_KEY = 'foligraph-studio-token';

/** The token from "#token=..." (then removed from the address bar), or the one of this tab's session. */
export function takeToken(): string | null {
  if (typeof window === 'undefined') return null;
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const fromHash = hash.get('token');
  if (fromHash) {
    sessionStorage.setItem(TOKEN_KEY, fromHash);
    hash.delete('token');
    const rest = hash.toString();
    history.replaceState(history.state, '', window.location.pathname + window.location.search + (rest ? `#${rest}` : ''));
    return fromHash;
  }
  return sessionStorage.getItem(TOKEN_KEY);
}

export function forgetToken() {
  if (typeof window !== 'undefined') sessionStorage.removeItem(TOKEN_KEY);
}

const enc = encodeURIComponent;

export class HttpHelper implements HelperApi {
  readonly kind = 'http' as const;
  constructor(
    private readonly token: string,
    private readonly base = '',
  ) {}

  async request(method: string, path: string, init: { body?: BodyInit; type?: string } = {}): Promise<Response> {
    const headers: Record<string, string> = { 'x-foligraph-token': this.token };
    if (init.type) headers['content-type'] = init.type;
    let res: Response;
    try {
      res = await fetch(this.base + path, { method, headers, body: init.body ?? null, cache: 'no-store' });
    } catch (e) {
      throw new HelperError(0, { error: 'The Studio helper cannot be reached. Is "foligraph studio" still running?', code: 'offline', detail: (e as Error).message });
    }
    if (!res.ok) {
      let body: ApiError = { error: `The Studio helper answered ${res.status} ${res.statusText}` };
      try {
        const data = (await res.json()) as Partial<ApiError>;
        if (data && typeof data.error === 'string') body = data as ApiError;
      } catch {
        /* not JSON */
      }
      throw new HelperError(res.status, body);
    }
    return res;
  }

  private async json<T>(method: string, path: string, data?: unknown): Promise<T> {
    const res = await this.request(
      method,
      path,
      data === undefined ? {} : { body: JSON.stringify(data), type: 'application/json' },
    );
    return (await res.json()) as T;
  }

  // ---- files (used by HelperFileSystem) ----
  fsList(path: string) {
    return this.json<DirEntry[]>('GET', `/api/fs/list?path=${enc(path)}`);
  }
  async fsRead(path: string) {
    return (await this.request('GET', `/api/fs/read?path=${enc(path)}`)).text();
  }
  async fsReadBytes(path: string) {
    return new Uint8Array(await (await this.request('GET', `/api/fs/read?path=${enc(path)}`)).arrayBuffer());
  }
  /** A folder tree in one request (helpers without the route answer 404: fall back to list/read). */
  fsSnapshot(path: string) {
    return this.json<{ dirs: Record<string, DirEntry[]>; files: Record<string, string> }>('GET', `/api/fs/snapshot?path=${enc(path)}`);
  }
  async fsExists(path: string) {
    return (await this.json<{ exists: boolean }>('GET', `/api/fs/exists?path=${enc(path)}`)).exists;
  }
  async fsWrite(path: string, text: string) {
    await this.request('PUT', `/api/fs/write?path=${enc(path)}`, { body: text, type: 'text/plain; charset=utf-8' });
  }
  async fsMkdir(path: string) {
    await this.request('POST', `/api/fs/mkdir?path=${enc(path)}`);
  }
  async fsRemove(path: string) {
    await this.request('DELETE', `/api/fs/remove?path=${enc(path)}`);
  }

  // ---- git, changes, review requests ----
  session() {
    return this.json<Session>('GET', '/api/session');
  }
  listChanges() {
    return this.json<ChangeSummary[]>('GET', '/api/changes');
  }
  startChange(req: StartChange) {
    return this.json<ChangeSummary>('POST', '/api/changes', req);
  }
  checkout(branch: string) {
    return this.json<Session>('POST', '/api/changes/checkout', { branch });
  }
  commit(req: CommitRequest) {
    return this.json<CommitResult>('POST', '/api/commit', req);
  }
  submit(name: string, req: SubmitRequest) {
    return this.json<ReviewRequest>('POST', `/api/changes/${enc(name)}/submit`, req);
  }
  review(name: string) {
    return this.json<ReviewRequest | null>('GET', `/api/changes/${enc(name)}/review`);
  }
  merge(name: string) {
    return this.json<ReviewRequest>('POST', `/api/changes/${enc(name)}/merge`, {});
  }
  discard(name: string) {
    return this.json<{ ok: true }>('POST', `/api/changes/${enc(name)}/discard`, {});
  }
  reopen(name: string) {
    return this.json<ReviewRequest>('POST', `/api/changes/${enc(name)}/reopen`, {});
  }
  update(name: string) {
    return this.json<CommitResult>('POST', `/api/changes/${enc(name)}/update`, {});
  }
  changeFiles(name: string, at: 'base' | 'head') {
    return this.json<ChangeFiles>('GET', `/api/changes/${enc(name)}/files?at=${at}`);
  }
  conflicts(name: string) {
    return this.json<Conflict[]>('GET', `/api/changes/${enc(name)}/conflicts`);
  }
  resolve(name: string, req: ResolveRequest) {
    return this.json<CommitResult>('POST', `/api/changes/${enc(name)}/resolve`, req);
  }
  async uploadAsset(file: File) {
    const res = await this.request('POST', `/api/assets?name=${enc(file.name)}`, {
      body: file,
      type: file.type || 'application/octet-stream',
    });
    return (await res.json()) as AssetUploaded;
  }
  async readAsset(key: string) {
    return (await this.request('GET', `/api/assets/${enc(key)}`)).arrayBuffer();
  }
}

/** The change name of a branch ("change/spring" -> "spring"), or null for main / other branches. */
export function changeName(session: Pick<Session, 'branch' | 'branchPrefix'> | null): string | null {
  if (!session) return null;
  return session.branch.startsWith(session.branchPrefix) ? session.branch.slice(session.branchPrefix.length) : null;
}

/** The text shown to the editor for any error, with the helper's / git hosting's detail verbatim. */
export function errorText(e: unknown): { text: string; detail?: string } {
  if (e instanceof HelperError) return e.detail ? { text: e.message, detail: e.detail } : { text: e.message };
  if (e instanceof Error) return { text: e.message };
  return { text: String(e) };
}
