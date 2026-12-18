/**
 * HostingApi: the git hosting's pull request (GitHub) or merge request
 * (GitLab) REST API, with fetch only: the helper's HostingClient (which
 * finds the editor's token) and the Studio's browser git both use it.
 */
import type { Check, Comment, HostingKind, Review, ReviewRequest } from './api.js';
import { trimSlashes } from '@foligraph/core';
import { HelperError } from './errors.js';

export interface HostingInfo {
  kind: HostingKind;
  /** GitHub: the owner; GitLab: the namespace (group/subgroup). */
  owner: string;
  repo: string;
  host: string;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface ReviewRequestSummary {
  number: number;
  url: string;
  title: string;
  state: 'open' | 'closed' | 'merged';
  branch: string;
}

export interface HostingApiOptions {
  fetch?: FetchLike;
  /** A token to use instead of looking one up. */
  token?: string | null;
  /** Looks the token up when none is given. */
  findToken?: (info: HostingInfo) => Promise<string | null>;
  /** How to sign in, said when there is no token (default: the gh / glab login). */
  signInHint?: string;
  /** The User-Agent header (default "foligraph-studio-helper"; null: none, as in a browser). */
  userAgent?: string | null;
  /** API base URL, e.g. https://api.github.com or https://gitlab.com/api/v4. */
  apiBase?: string;
  /** Timeouts and retries (default HOSTING_RETRY); tests shorten them. */
  retry?: RetryPolicy;
}

/**
 * How long a call to the git hosting may take and how a transient failure is
 * retried (ADR "Outside outages fail fast"). Every attempt has a timeout; a
 * network error, a timeout and an answer 408, 429, 500, 502, 503 or 504 are
 * transient. A call that is safe to repeat is retried with exponential backoff
 * and full jitter, waiting at least what Retry-After asks, and no retry starts
 * that would end past the deadline: then the call is refused as temporary.
 */
export interface RetryPolicy {
  /** One attempt gives up after this many ms. */
  timeout?: number;
  /** Retries of a transient failure. */
  retries?: number;
  /** The first backoff in ms, doubled at each retry; the wait is random in [0, backoff). */
  baseDelay?: number;
  /** The longest backoff in ms. */
  maxDelay?: number;
  /** The whole call, retries and waits included, ends within this many ms. */
  deadline?: number;
  /** Waits (tests record the waits instead). */
  sleep?: (ms: number) => Promise<void>;
  /** A number in [0, 1) (tests). */
  random?: () => number;
}

export const HOSTING_RETRY = { timeout: 10_000, retries: 3, baseDelay: 250, maxDelay: 4_000, deadline: 30_000 } as const;

const TRANSIENT = new Set([408, 429, 500, 502, 503, 504]);

/** Retry-After in ms: delta seconds or an HTTP date (RFC 9110 10.2.3). */
export function retryAfterMs(value: string | null, now = Date.now()): number | undefined {
  if (!value) return undefined;
  if (/^\d+$/.test(value.trim())) return Number(value.trim()) * 1000;
  const at = Date.parse(value);
  return Number.isNaN(at) ? undefined : Math.max(0, at - now);
}

// ---------- remote URL ----------

/**
 * The git hosting of a remote URL: scp-like SSH (git@github.com:owner/repo.git),
 * ssh://, https:// and git:// forms. GitHub and GitLab are told apart by the
 * host name unless `kind` says which it is (self-hosted GitLab on any domain).
 */
export function parseRemoteUrl(url: string, kind?: HostingKind): HostingInfo | null {
  const u = url.trim();
  let host: string;
  let path: string;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(u)) {
    let parsed: URL;
    try {
      parsed = new URL(u);
    } catch {
      return null;
    }
    if (!['ssh:', 'https:', 'http:', 'git:', 'git+ssh:', 'ssh+git:'].includes(parsed.protocol)) return null;
    host = parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.host : parsed.hostname;
    path = decodeURIComponent(parsed.pathname);
  } else {
    const m = /^(?:[^@/]+@)?([^:/]+):(.+)$/.exec(u);
    if (!m) return null;
    host = m[1]!;
    path = m[2]!;
  }
  const trimmed = trimSlashes(path);
  const segs = (trimmed.endsWith('.git') ? trimmed.slice(0, -4) : trimmed).split('/').filter(Boolean);
  if (segs.length < 2) return null;
  const repo = segs.pop()!;
  const owner = segs.join('/');
  const h = host.toLowerCase();
  const k: HostingKind | null = kind ?? (h.includes('github') ? 'github' : h.includes('gitlab') ? 'gitlab' : null);
  if (!k) return null;
  return { kind: k, owner, repo, host: h };
}

// ---------- findings of the Foligraph Check Run ----------

/**
 * The findings the CLI attached to its Check Run: a JSON object with a
 * "findings" array (or the array itself), as the whole text or in a fenced
 * ```json block of the check's output.
 */
/**
 * The text of each fenced block (``` and an info string such as json on the first line, up to the next ```),
 * found with indexOf in linear time; a lazy regular expression backtracks on many unclosed fences.
 */
export function fencedBlocks(text: string): string[] {
  const out: string[] = [];
  for (let at = 0; ; ) {
    const open = text.indexOf('```', at);
    if (open < 0) break;
    const line = text.indexOf('\n', open + 3);
    if (line < 0) break;
    const close = text.indexOf('```', line + 1);
    if (close < 0) break;
    out.push(text.slice(line + 1, close));
    at = close + 3;
  }
  return out;
}

export function parseCheckFindings(text: string | null | undefined): Check['findings'] {
  if (!text) return undefined;
  const candidates = [text, ...fencedBlocks(text)];
  for (const c of candidates) {
    try {
      const data = JSON.parse(c) as unknown;
      const list = Array.isArray(data) ? data : (data as { findings?: unknown })?.findings;
      if (!Array.isArray(list)) continue;
      return list
        .filter((f): f is Record<string, unknown> => !!f && typeof f === 'object' && typeof (f as { message?: unknown }).message === 'string')
        .map((f) => {
          const out: { entry?: string; field?: string; message: string } = { message: f.message as string };
          if (typeof f.entry === 'string') out.entry = f.entry;
          if (typeof f.field === 'string') out.field = f.field;
          return out;
        });
    } catch {
      // not JSON
    }
  }
  return undefined;
}

// ---------- client ----------

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export class HostingApi {
  readonly info: HostingInfo;
  private readonly fetchFn: FetchLike;
  private readonly findToken: (info: HostingInfo) => Promise<string | null>;
  private readonly signInHint: string | undefined;
  private readonly userAgent: string | null;
  private readonly apiBase: string;
  private readonly retry: Required<Omit<RetryPolicy, 'sleep' | 'random'>> & Pick<RetryPolicy, 'sleep' | 'random'>;
  private token: Promise<string | null> | undefined;

  constructor(info: HostingInfo, options: HostingApiOptions = {}) {
    this.info = info;
    this.fetchFn = options.fetch ?? ((input, init) => fetch(input, init));
    this.findToken = options.findToken ?? (async () => null);
    this.signInHint = options.signInHint;
    this.userAgent = options.userAgent === undefined ? 'foligraph-studio-helper' : options.userAgent;
    if (options.token !== undefined) this.token = Promise.resolve(options.token);
    this.retry = { ...HOSTING_RETRY, ...options.retry };
    this.apiBase =
      options.apiBase ??
      (info.kind === 'github'
        ? info.host === 'github.com'
          ? 'https://api.github.com'
          : `https://${info.host}/api/v3`
        : `https://${info.host}/api/v4`);
  }

  private getToken(): Promise<string | null> {
    this.token ??= this.findToken(this.info);
    return this.token;
  }

  async hasToken(): Promise<boolean> {
    return !!(await this.getToken());
  }

  private get project(): string {
    return encodeURIComponent(`${this.info.owner}/${this.info.repo}`);
  }

  private get repoPath(): string {
    return `/repos/${encodeURIComponent(this.info.owner)}/${encodeURIComponent(this.info.repo)}`;
  }

  /** The hosting's name for messages. */
  private get name(): string {
    return this.info.kind === 'github' ? 'GitHub' : 'GitLab';
  }

  /**
   * One API call; non-2xx answers become a HelperError with the hosting's message as detail.
   * A transient failure is retried when the call is safe to repeat: by default GET, HEAD and
   * DELETE; a caller marks another call `retry: true` when repeating it changes nothing more
   * (a git object, a ref moved to the same commit, a GraphQL query). When the hosting does not
   * answer in time the call is refused as temporary: 503 "hosting-unavailable" with Retry-After.
   */
  async request<T = Json>(method: string, path: string, body?: unknown, options: { allow?: number[]; retry?: boolean } = {}): Promise<T | null> {
    const token = await this.getToken();
    const cli = this.info.kind === 'github' ? `gh auth login --hostname ${this.info.host}` : `glab auth login --hostname ${this.info.host}`;
    if (!token) {
      const hint = this.signInHint ?? `sign in with "${cli}" or set ${this.info.kind === 'github' ? 'GH_TOKEN' : 'GITLAB_TOKEN'}`;
      throw new HelperError(`No token for ${this.info.host}: ${hint}`, {
        status: 401,
        code: 'no-token',
      });
    }
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (this.userAgent) headers['User-Agent'] = this.userAgent;
    if (this.info.kind === 'github') {
      headers.Accept = 'application/vnd.github+json';
      headers['X-GitHub-Api-Version'] = '2022-11-28';
    } else {
      headers.Accept = 'application/json';
    }
    const init: RequestInit = { method, headers };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const policy = this.retry;
    const repeatable = options.retry ?? ['GET', 'HEAD', 'DELETE'].includes(method);
    const sleep = policy.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
    const random = policy.random ?? Math.random;
    const started = Date.now();
    for (let attempt = 0; ; attempt++) {
      let res: Response | undefined;
      let text = '';
      let failure: string;
      const left = policy.deadline - (Date.now() - started);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), Math.max(0, Math.min(policy.timeout, left)));
      try {
        res = await this.fetchFn(this.apiBase + path, { ...init, signal: controller.signal });
        if (!options.allow?.includes(res.status)) text = await res.text();
      } catch (e) {
        res = undefined;
        failure = controller.signal.aborted ? `no answer within ${Math.min(policy.timeout, left)} ms` : (e as Error).message;
      } finally {
        clearTimeout(timer);
      }
      let wait: number | undefined;
      if (res) {
        if (options.allow?.includes(res.status)) return null;
        const limited = res.status === 403 && (res.headers.get('retry-after') !== null || res.headers.get('x-ratelimit-remaining') === '0');
        if (!TRANSIENT.has(res.status) && !limited) return this.answer<T>(method, path, res, text);
        failure = `${res.status} ${res.statusText}`.trim();
        wait = retryAfterMs(res.headers.get('retry-after'));
      }
      const backoff = random() * Math.min(policy.maxDelay, policy.baseDelay * 2 ** attempt);
      const delay = Math.max(backoff, wait ?? 0);
      if (!repeatable || attempt >= policy.retries || Date.now() - started + delay >= policy.deadline) {
        throw new HelperError(`${this.name} is not answering: try again in a moment`, {
          status: 503,
          code: 'hosting-unavailable',
          detail: `${method} ${path.split('?')[0]}: ${failure!}${attempt ? ` (${attempt + 1} attempts)` : ''}`,
          retryAfter: Math.max(1, Math.ceil((wait ?? 10_000) / 1000)),
        });
      }
      await sleep(delay);
    }
  }

  /** An answer that is not transient: its JSON, or the hosting's refusal as a HelperError. */
  private answer<T>(method: string, path: string, res: Response, text: string): T {
    let data: unknown = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch {
        data = text;
      }
    }
    if (!res.ok) {
      const d = data as Json | string | null;
      const detail =
        typeof d === 'string'
          ? d
          : [d?.message, d?.error, ...(Array.isArray(d?.errors) ? d.errors.map((e: Json | string) => (typeof e === 'string' ? e : e.message ?? e.code)) : [])]
              .filter((x) => typeof x === 'string' && x)
              .join(': ') || (d ? JSON.stringify(d) : res.statusText);
      const code =
        res.status === 401 ? 'hosting-auth' : res.status === 403 ? 'hosting-denied' : res.status === 404 ? 'not-found' : 'hosting-refused';
      throw new HelperError(`${this.name} refused ${method} ${path.split('?')[0]} (${res.status})`, {
        status: res.status === 401 || res.status === 403 || res.status === 404 ? res.status : res.status >= 500 ? 502 : 409,
        code,
        detail,
      });
    }
    return data as T;
  }

  private async get<T = Json>(path: string): Promise<T> {
    return (await this.request<T>('GET', path))!;
  }

  // ---------- mapping ----------

  private summaryOf(r: Json): ReviewRequestSummary {
    if (this.info.kind === 'github') {
      return {
        number: r.number,
        url: r.html_url,
        title: r.title,
        state: r.merged_at || r.merged ? 'merged' : r.state === 'open' ? 'open' : 'closed',
        branch: r.head?.ref,
      };
    }
    return {
      number: r.iid,
      url: r.web_url,
      title: r.title,
      state: r.state === 'merged' ? 'merged' : r.state === 'opened' ? 'open' : 'closed',
      branch: r.source_branch,
    };
  }

  // ---------- operations ----------

  /**
   * Opens a pull/merge request from the branch to the base branch. Opening is not repeated
   * blindly: when the answer is lost or the hosting says the request exists already, the
   * open request of the branch is looked up, so one branch never gets two.
   */
  async openReviewRequest(req: { branch: string; base: string; title: string; body?: string }): Promise<ReviewRequest> {
    try {
      return await this.createReviewRequest(req);
    } catch (e) {
      if (!(e instanceof HelperError) || !['hosting-unavailable', 'hosting-refused'].includes(e.code ?? '')) throw e;
      const open = await this.findReviewRequest(req.branch).catch(() => null);
      if (open?.state === 'open') return this.getReviewRequest(open.number);
      throw e;
    }
  }

  private async createReviewRequest(req: { branch: string; base: string; title: string; body?: string }): Promise<ReviewRequest> {
    if (this.info.kind === 'github') {
      const pr = await this.request<Json>('POST', `${this.repoPath}/pulls`, {
        title: req.title,
        head: req.branch,
        base: req.base,
        body: req.body ?? '',
      });
      return this.getReviewRequest(pr!.number);
    }
    const mr = await this.request<Json>('POST', `/projects/${this.project}/merge_requests`, {
      source_branch: req.branch,
      target_branch: req.base,
      title: req.title,
      description: req.body ?? '',
      remove_source_branch: true,
    });
    return this.getReviewRequest(mr!.iid);
  }

  /** The review request of a branch: the open one, else the most recent. */
  async findReviewRequest(branch: string): Promise<ReviewRequestSummary | null> {
    const list =
      this.info.kind === 'github'
        ? await this.get<Json[]>(
            `${this.repoPath}/pulls?state=all&per_page=100&head=${encodeURIComponent(`${this.info.owner.split('/')[0]}:${branch}`)}`,
          )
        : await this.get<Json[]>(`/projects/${this.project}/merge_requests?state=all&per_page=100&source_branch=${encodeURIComponent(branch)}`);
    const items = list.map((r) => this.summaryOf(r)).filter((r) => r.branch === branch);
    return items.find((r) => r.state === 'open') ?? items.sort((a, b) => b.number - a.number)[0] ?? null;
  }

  /** The most recent review requests of branches with a prefix, by branch. */
  async listReviewRequests(prefix: string): Promise<Map<string, ReviewRequestSummary>> {
    const list =
      this.info.kind === 'github'
        ? await this.get<Json[]>(`${this.repoPath}/pulls?state=all&per_page=100&sort=updated&direction=desc`)
        : await this.get<Json[]>(`/projects/${this.project}/merge_requests?state=all&per_page=100&order_by=updated_at&sort=desc`);
    const out = new Map<string, ReviewRequestSummary>();
    for (const r of list.map((x) => this.summaryOf(x))) {
      if (!r.branch?.startsWith(prefix)) continue;
      const seen = out.get(r.branch);
      if (!seen || (seen.state !== 'open' && r.state === 'open')) out.set(r.branch, r);
    }
    return out;
  }

  /** A review request with its reviews, comments, checks and missing approvals. */
  async getReviewRequest(number: number): Promise<ReviewRequest> {
    return this.info.kind === 'github' ? this.getPullRequest(number) : this.getMergeRequest(number);
  }

  private async getPullRequest(number: number): Promise<ReviewRequest> {
    const base = `${this.repoPath}`;
    const pr = await this.get(`${base}/pulls/${number}`);
    const [reviewsRaw, issueComments, diffComments] = await Promise.all([
      this.get<Json[]>(`${base}/pulls/${number}/reviews?per_page=100`),
      this.get<Json[]>(`${base}/issues/${number}/comments?per_page=100`),
      this.get<Json[]>(`${base}/pulls/${number}/comments?per_page=100`),
    ]);
    const sha = pr.head?.sha as string | undefined;
    const [checkRuns, status] = sha
      ? await Promise.all([
          this.request<Json>('GET', `${base}/commits/${sha}/check-runs?per_page=100`, undefined, { allow: [403, 404] }),
          this.request<Json>('GET', `${base}/commits/${sha}/status`, undefined, { allow: [403, 404] }),
        ])
      : [null, null];

    // The latest decisive review of each reviewer (a later comment does not undo an approval).
    const latest = new Map<string, Review>();
    for (const r of reviewsRaw) {
      const author = r.user?.login as string | undefined;
      if (!author) continue;
      const state: Review['state'] | null =
        r.state === 'APPROVED'
          ? 'approved'
          : r.state === 'CHANGES_REQUESTED'
            ? 'changes-requested'
            : r.state === 'COMMENTED'
              ? 'commented'
              : r.state === 'PENDING'
                ? 'pending'
                : null;
      if (r.state === 'DISMISSED') {
        latest.delete(author);
        continue;
      }
      if (!state) continue;
      const prev = latest.get(author);
      if (state === 'commented' && prev && prev.state !== 'commented') continue;
      const review: Review = { author, state };
      if (r.submitted_at) review.submittedAt = r.submitted_at;
      latest.set(author, review);
    }
    const requested: string[] = [
      ...((pr.requested_reviewers ?? []) as Json[]).map((u) => u.login as string),
      ...((pr.requested_teams ?? []) as Json[]).map((t) => `${this.info.owner}/${t.slug as string}`),
    ];
    for (const r of requested) if (!latest.has(r)) latest.set(r, { author: r, state: 'pending' });
    const reviews = [...latest.values()];
    const missingApprovals = [
      ...requested.filter((r) => latest.get(r)?.state !== 'approved'),
      ...reviews.filter((r) => r.state === 'changes-requested' && !requested.includes(r.author)).map((r) => r.author),
    ];

    const comments: Comment[] = [
      ...issueComments.map((c): Comment => ({ author: c.user?.login ?? '', body: c.body ?? '', createdAt: c.created_at })),
      ...diffComments.map((c): Comment => ({ author: c.user?.login ?? '', body: c.body ?? '', createdAt: c.created_at, path: c.path })),
    ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    const checks: Check[] = [];
    for (const run of (checkRuns?.check_runs ?? []) as Json[]) {
      const check: Check = { name: run.name, status: githubRunStatus(run.status, run.conclusion) };
      if (run.html_url) check.url = run.html_url;
      const findings = parseCheckFindings(run.output?.text) ?? parseCheckFindings(run.output?.summary);
      if (findings) check.findings = findings;
      checks.push(check);
    }
    for (const s of (status?.statuses ?? []) as Json[]) {
      if (checks.some((c) => c.name === s.context)) continue;
      const check: Check = {
        name: s.context,
        status: s.state === 'success' ? 'success' : s.state === 'pending' ? 'in-progress' : 'failure',
      };
      if (s.target_url) check.url = s.target_url;
      checks.push(check);
    }

    const state: ReviewRequest['state'] = pr.merged || pr.merged_at ? 'merged' : pr.state === 'open' ? 'open' : 'closed';
    let mergeable: ReviewRequest['mergeable'] = 'unknown';
    if (state === 'open') {
      if (pr.mergeable === false || pr.mergeable_state === 'dirty') mergeable = 'conflicts';
      else if (['clean', 'unstable', 'has_hooks'].includes(pr.mergeable_state)) mergeable = 'clean';
      else if (['blocked', 'behind', 'draft'].includes(pr.mergeable_state)) mergeable = 'blocked';
    }
    return { number: pr.number, url: pr.html_url, title: pr.title, state, missingApprovals, reviews, comments, checks, mergeable };
  }

  private async getMergeRequest(iid: number): Promise<ReviewRequest> {
    const base = `/projects/${this.project}/merge_requests/${iid}`;
    const mr = await this.get(base);
    const [approvals, approvalState, notes] = await Promise.all([
      this.request<Json>('GET', `${base}/approvals`, undefined, { allow: [403, 404] }),
      this.request<Json>('GET', `${base}/approval_state`, undefined, { allow: [403, 404] }),
      this.get<Json[]>(`${base}/notes?sort=asc&order_by=created_at&per_page=100`),
    ]);
    const sha = (mr.sha ?? mr.diff_refs?.head_sha) as string | undefined;
    const statuses = sha
      ? await this.request<Json[]>('GET', `/projects/${this.project}/repository/commits/${sha}/statuses?per_page=100`, undefined, {
          allow: [403, 404],
        })
      : null;

    const approvedBy = new Set<string>(((approvals?.approved_by ?? []) as Json[]).map((a) => a.user?.username as string).filter(Boolean));
    const reviews: Review[] = [...approvedBy].map((author) => ({ author, state: 'approved' }));
    for (const r of (mr.reviewers ?? []) as Json[]) {
      if (!approvedBy.has(r.username)) reviews.push({ author: r.username, state: 'pending' });
    }

    const missing = new Set<string>();
    const rules = (approvalState?.rules ?? []) as Json[];
    if (rules.length) {
      for (const rule of rules) {
        if (rule.approved) continue;
        const eligible = ((rule.eligible_approvers ?? []) as Json[]).map((u) => u.username as string).filter((u) => !approvedBy.has(u));
        if (eligible.length) eligible.forEach((u) => missing.add(u));
        else missing.add(rule.name as string);
      }
    } else if (approvals && (approvals.approvals_left ?? 0) > 0) {
      const candidates = [
        ...((mr.reviewers ?? []) as Json[]).map((u) => u.username as string),
        ...((approvals.suggested_approvers ?? []) as Json[]).map((u) => u.username as string),
      ].filter((u) => u && !approvedBy.has(u));
      if (candidates.length) candidates.forEach((u) => missing.add(u));
      else missing.add(`${approvals.approvals_left} more approval${approvals.approvals_left === 1 ? '' : 's'}`);
    }

    const comments: Comment[] = notes
      .filter((n) => !n.system)
      .map((n) => {
        const c: Comment = { author: n.author?.username ?? '', body: n.body ?? '', createdAt: n.created_at };
        const path = n.position?.new_path ?? n.position?.old_path;
        if (path) c.path = path;
        return c;
      });

    const checks: Check[] = [];
    for (const s of (statuses ?? []) as Json[]) {
      if (checks.some((c) => c.name === s.name)) continue; // newest first
      const check: Check = { name: s.name, status: gitlabStatus(s.status, s.allow_failure) };
      if (s.target_url) check.url = s.target_url;
      const findings = parseCheckFindings(s.description);
      if (findings) check.findings = findings;
      checks.push(check);
    }
    if (!checks.length && mr.head_pipeline) {
      const check: Check = { name: 'pipeline', status: gitlabStatus(mr.head_pipeline.status, false) };
      if (mr.head_pipeline.web_url) check.url = mr.head_pipeline.web_url;
      checks.push(check);
    }

    const state: ReviewRequest['state'] = mr.state === 'merged' ? 'merged' : mr.state === 'opened' ? 'open' : 'closed';
    let mergeable: ReviewRequest['mergeable'] = 'unknown';
    if (state === 'open') {
      const d = mr.detailed_merge_status as string | undefined;
      if (mr.has_conflicts || d === 'conflict' || d === 'broken_status' || mr.merge_status === 'cannot_be_merged') mergeable = 'conflicts';
      else if (d === 'mergeable' || (!d && mr.merge_status === 'can_be_merged')) mergeable = 'clean';
      else if (d && !['checking', 'unchecked', 'preparing', 'approvals_syncing'].includes(d)) mergeable = 'blocked';
    }
    return {
      number: mr.iid,
      url: mr.web_url,
      title: mr.title,
      state,
      missingApprovals: [...missing],
      reviews,
      comments,
      checks,
      mergeable,
    };
  }

  /** Merges the review request in the git hosting and deletes its branch there. */
  async merge(number: number, branch: string): Promise<ReviewRequest> {
    if (this.info.kind === 'github') {
      let lastError: unknown;
      for (const method of ['merge', 'squash', 'rebase']) {
        try {
          await this.request('PUT', `${this.repoPath}/pulls/${number}/merge`, { merge_method: method });
          lastError = undefined;
          break;
        } catch (e) {
          lastError = e;
          // A repository may allow only some merge methods.
          if (!(e instanceof HelperError && /merge method|not allowed|are not allowed/i.test(e.detail ?? ''))) break;
        }
      }
      if (lastError) throw lastError;
    } else {
      await this.request('PUT', `/projects/${this.project}/merge_requests/${number}/merge`, { should_remove_source_branch: true });
    }
    await this.deleteBranch(branch);
    return this.getReviewRequest(number);
  }

  async close(number: number): Promise<void> {
    // Setting a state twice leaves it set: safe to repeat.
    if (this.info.kind === 'github') await this.request('PATCH', `${this.repoPath}/pulls/${number}`, { state: 'closed' }, { retry: true });
    else await this.request('PUT', `/projects/${this.project}/merge_requests/${number}`, { state_event: 'close' }, { retry: true });
  }

  async reopen(number: number): Promise<ReviewRequest> {
    if (this.info.kind === 'github') await this.request('PATCH', `${this.repoPath}/pulls/${number}`, { state: 'open' });
    else await this.request('PUT', `/projects/${this.project}/merge_requests/${number}`, { state_event: 'reopen' });
    return this.getReviewRequest(number);
  }

  /** Deletes a branch in the git hosting (gone already is fine). */
  async deleteBranch(branch: string): Promise<void> {
    const ref = branch.split('/').map(encodeURIComponent).join('/');
    if (this.info.kind === 'github') {
      await this.request('DELETE', `${this.repoPath}/git/refs/heads/${ref}`, undefined, { allow: [404, 422] });
    } else {
      await this.request('DELETE', `/projects/${this.project}/repository/branches/${encodeURIComponent(branch)}`, undefined, { allow: [404] });
    }
  }
}

function githubRunStatus(status: string, conclusion: string | null): Check['status'] {
  if (status === 'queued' || status === 'waiting' || status === 'requested' || status === 'pending') return 'queued';
  if (status === 'in_progress') return 'in-progress';
  switch (conclusion) {
    case 'success':
      return 'success';
    case 'neutral':
    case 'stale':
      return 'neutral';
    case 'skipped':
      return 'skipped';
    default:
      return 'failure';
  }
}

function gitlabStatus(status: string, allowFailure: boolean): Check['status'] {
  switch (status) {
    case 'success':
      return 'success';
    case 'running':
      return 'in-progress';
    case 'skipped':
      return 'skipped';
    case 'manual':
      return 'neutral';
    case 'failed':
    case 'canceled':
    case 'canceling':
      return allowFailure ? 'neutral' : 'failure';
    default:
      return 'queued';
  }
}
