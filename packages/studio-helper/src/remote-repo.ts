/**
 * The repository itself through the git hosting's REST (and GitHub's
 * GraphQL) API: branches, trees, blobs, merge bases and commits. Both APIs
 * answer pages with CORS, so a page reaches them with the editor's token
 * and no proxy. GitHub makes any commit, merges included (Git Data API);
 * GitLab makes a commit of many files in one call, but not a merge commit:
 * there a merge of main is written as one commit on top of main (the
 * change's commits squashed, the branch moved with force).
 */
import { HelperError } from './errors.js';
import type { HostingApi } from './hosting-api.js';

/** A file's new content in a commit: text, bytes, an existing blob, or null to delete it. */
export type FileChange = string | Uint8Array | { sha: string } | null;

export interface CommitSpec {
  branch: string;
  message: string;
  /** The parent (GitHub: also the second parent of a merge). The changes are relative to parents[0]. */
  parents: [string] | [string, string];
  changes: Map<string, FileChange>;
  /** Paths that exist in parents[0] (GitLab names an action create or update by it). */
  exists: (path: string) => boolean;
  /** Create the branch (it must not exist). */
  create?: boolean;
  /** Move the branch even if the commit does not follow its tip. */
  force?: boolean;
}

export interface RemoteRepo {
  /** A merge commit (two parents) can be made. */
  readonly mergeCommits: boolean;
  defaultBranch(): Promise<string>;
  /** Branches whose name starts with the prefix, with their tip. */
  branches(prefix: string): Promise<Map<string, string>>;
  branchSha(branch: string): Promise<string | null>;
  /** Every file of a commit: path → blob sha. */
  tree(commit: string): Promise<Map<string, string>>;
  /** Blob contents by sha (from `at`, a commit that has them). */
  blobs(shas: string[], at: string): Promise<Map<string, Uint8Array>>;
  mergeBase(a: string, b: string): Promise<string | null>;
  /** Commits of head not in base. */
  ahead(base: string, head: string): Promise<number>;
  createBranch(branch: string, sha: string): Promise<void>;
  /** Makes the commit and moves (or creates) the branch to it; returns its sha. */
  commit(spec: CommitSpec): Promise<string>;
}

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const enc = encodeURIComponent;
const utf8 = new TextEncoder();

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s+/g, ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

const isText = (b: Uint8Array) => {
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(b);
    return !b.includes(0);
  } catch {
    return false;
  }
};

/** Runs fn over items with at most n in flight. */
async function pool<T>(items: T[], n: number, fn: (item: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) await fn(items[i++]!);
    }),
  );
}

// ---------- GitHub ----------

export class GitHubRepo implements RemoteRepo {
  readonly mergeCommits = true;
  constructor(
    private readonly api: HostingApi,
    /** The GraphQL endpoint (default: next to the REST API). */
    private readonly graphql?: string,
  ) {}

  private get repo() {
    return `/repos/${enc(this.api.info.owner)}/${enc(this.api.info.repo)}`;
  }

  private req<T = Json>(method: string, path: string, body?: unknown, allow?: number[], retry?: boolean) {
    return this.api.request<T>(method, path, body, { ...(allow ? { allow } : {}), ...(retry ? { retry } : {}) });
  }

  async defaultBranch(): Promise<string> {
    return ((await this.req('GET', this.repo))!.default_branch as string) ?? 'main';
  }

  async branches(prefix: string): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    for (let page = 1; page < 50; page++) {
      const refs = (await this.req<Json[]>('GET', `${this.repo}/git/matching-refs/heads/${prefix.split('/').map(enc).join('/')}?per_page=100&page=${page}`))!;
      for (const r of refs) out.set((r.ref as string).replace(/^refs\/heads\//, ''), r.object.sha);
      if (refs.length < 100) break;
    }
    return out;
  }

  async branchSha(branch: string): Promise<string | null> {
    const r = await this.req('GET', `${this.repo}/git/ref/heads/${branch.split('/').map(enc).join('/')}`, undefined, [404]);
    return r ? (r.object.sha as string) : null;
  }

  private async commitOf(sha: string): Promise<{ tree: string; parents: string[] }> {
    const c = (await this.req('GET', `${this.repo}/git/commits/${sha}`))!;
    return { tree: c.tree.sha, parents: (c.parents as Json[]).map((p) => p.sha) };
  }

  async tree(commit: string): Promise<Map<string, string>> {
    const { tree } = await this.commitOf(commit);
    const t = (await this.req('GET', `${this.repo}/git/trees/${tree}?recursive=1`))!;
    const out = new Map<string, string>();
    for (const e of t.tree as Json[]) if (e.type === 'blob') out.set(e.path, e.sha);
    if (t.truncated) {
      // Too big for one answer: walk the folders one by one.
      out.clear();
      const walk = async (sha: string, prefix: string) => {
        const sub = (await this.req('GET', `${this.repo}/git/trees/${sha}`))!;
        for (const e of sub.tree as Json[]) {
          if (e.type === 'blob') out.set(prefix + e.path, e.sha);
          else if (e.type === 'tree') await walk(e.sha, `${prefix}${e.path}/`);
        }
      };
      await walk(tree, '');
    }
    return out;
  }

  async blobs(shas: string[], _at: string): Promise<Map<string, Uint8Array>> {
    const out = new Map<string, Uint8Array>();
    const want = [...new Set(shas)];
    // GraphQL: a hundred texts in one request (REST takes one request a file).
    const url = this.graphql ?? '/graphql';
    for (let i = 0; i < want.length; i += 100) {
      const part = want.slice(i, i + 100);
      const fields = part.map((sha, k) => `b${k}: object(oid: "${sha}") { ... on Blob { text isBinary } }`).join('\n');
      const query = `query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { ${fields} } }`;
      try {
        // A query reads only: safe to repeat.
        const r = await this.req('POST', url, { query, variables: { owner: this.api.info.owner, name: this.api.info.repo } }, undefined, true);
        const repo = r?.data?.repository as Json | undefined;
        part.forEach((sha, k) => {
          const b = repo?.[`b${k}`];
          if (b && !b.isBinary && typeof b.text === 'string') out.set(sha, utf8.encode(b.text));
        });
      } catch {
        // no GraphQL (an old GitHub Enterprise): REST below
      }
    }
    await pool(
      want.filter((s) => !out.has(s)),
      8,
      async (sha) => {
        const b = (await this.req('GET', `${this.repo}/git/blobs/${sha}`))!;
        out.set(sha, base64ToBytes(b.content as string));
      },
    );
    return out;
  }

  async mergeBase(a: string, b: string): Promise<string | null> {
    const c = await this.req('GET', `${this.repo}/compare/${a}...${b}?per_page=1`, undefined, [404]);
    return (c?.merge_base_commit?.sha as string | undefined) ?? null;
  }

  async ahead(base: string, head: string): Promise<number> {
    const c = await this.req('GET', `${this.repo}/compare/${base}...${head}?per_page=1`, undefined, [404]);
    return (c?.ahead_by as number | undefined) ?? 0;
  }

  async createBranch(branch: string, sha: string): Promise<void> {
    await this.req('POST', `${this.repo}/git/refs`, { ref: `refs/heads/${branch}`, sha });
  }

  async commit(spec: CommitSpec): Promise<string> {
    const { tree: baseTree } = await this.commitOf(spec.parents[0]);
    const entries: Json[] = [];
    for (const [path, c] of spec.changes) {
      if (c === null) entries.push({ path, mode: '100644', type: 'blob', sha: null });
      else if (typeof c === 'string') entries.push({ path, mode: '100644', type: 'blob', content: c });
      else if (c instanceof Uint8Array) {
        if (isText(c)) entries.push({ path, mode: '100644', type: 'blob', content: new TextDecoder().decode(c) });
        else {
          const blob = (await this.req('POST', `${this.repo}/git/blobs`, { content: bytesToBase64(c), encoding: 'base64' }, undefined, true))!;
          entries.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
        }
      } else entries.push({ path, mode: '100644', type: 'blob', sha: c.sha });
    }
    // Blobs, trees and commits are git objects no branch points at yet: making one twice leaves an
    // unreachable copy, nothing else, so they are retried. Only the ref update below shows the commit.
    const tree = (await this.req('POST', `${this.repo}/git/trees`, { base_tree: baseTree, tree: entries }, undefined, true))!;
    const commit = (await this.req('POST', `${this.repo}/git/commits`, { message: spec.message, tree: tree.sha, parents: spec.parents }, undefined, true))!;
    const ref = `${this.repo}/git/refs/heads/${spec.branch.split('/').map(enc).join('/')}`;
    if (spec.create) await this.createBranch(spec.branch, commit.sha);
    else {
      try {
        // Without force the hosting moves the branch only forward from the tip it has: a second writer
        // is refused. Moving it again to the same commit changes nothing, so it is retried.
        await this.req('PATCH', ref, { sha: commit.sha, force: !!spec.force }, undefined, true);
      } catch (e) {
        if (e instanceof HelperError && e.status === 409 && /fast.?forward/i.test(e.detail ?? '')) {
          throw new HelperError(`"${spec.branch}" moved on in the git hosting: reload the change and try again`, { status: 409, code: 'push-failed', detail: e.detail });
        }
        throw e;
      }
    }
    return commit.sha as string;
  }
}

// ---------- GitLab ----------

export class GitLabRepo implements RemoteRepo {
  readonly mergeCommits = false;
  constructor(private readonly api: HostingApi) {}

  private get project() {
    return `/projects/${enc(`${this.api.info.owner}/${this.api.info.repo}`)}`;
  }

  private req<T = Json>(method: string, path: string, body?: unknown, allow?: number[], retry?: boolean) {
    return this.api.request<T>(method, path, body, { ...(allow ? { allow } : {}), ...(retry ? { retry } : {}) });
  }

  async defaultBranch(): Promise<string> {
    return ((await this.req('GET', this.project))!.default_branch as string) ?? 'main';
  }

  async branches(prefix: string): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    for (let page = 1; page < 50; page++) {
      const list = (await this.req<Json[]>('GET', `${this.project}/repository/branches?search=${enc(`^${prefix}`)}&per_page=100&page=${page}`))!;
      for (const b of list) if ((b.name as string).startsWith(prefix)) out.set(b.name, b.commit.id);
      if (list.length < 100) break;
    }
    return out;
  }

  async branchSha(branch: string): Promise<string | null> {
    const b = await this.req('GET', `${this.project}/repository/branches/${enc(branch)}`, undefined, [404]);
    return b ? (b.commit.id as string) : null;
  }

  async tree(commit: string): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    for (let page = 1; page < 1000; page++) {
      const list = (await this.req<Json[]>('GET', `${this.project}/repository/tree?ref=${commit}&recursive=true&per_page=100&page=${page}`))!;
      for (const e of list) if (e.type === 'blob') out.set(e.path, e.id);
      if (list.length < 100) break;
    }
    return out;
  }

  async blobs(shas: string[], _at: string): Promise<Map<string, Uint8Array>> {
    const out = new Map<string, Uint8Array>();
    await pool([...new Set(shas)], 10, async (sha) => {
      const b = (await this.req('GET', `${this.project}/repository/blobs/${sha}`))!;
      out.set(sha, base64ToBytes(b.content as string));
    });
    return out;
  }

  async mergeBase(a: string, b: string): Promise<string | null> {
    const c = await this.req('GET', `${this.project}/repository/merge_base?refs[]=${a}&refs[]=${b}`, undefined, [400, 404]);
    return (c?.id as string | undefined) ?? null;
  }

  async ahead(base: string, head: string): Promise<number> {
    const c = await this.req('GET', `${this.project}/repository/compare?from=${base}&to=${head}&straight=false`, undefined, [404]);
    return ((c?.commits as unknown[] | undefined) ?? []).length;
  }

  async createBranch(branch: string, sha: string): Promise<void> {
    await this.req('POST', `${this.project}/repository/branches?branch=${enc(branch)}&ref=${sha}`);
  }

  async commit(spec: CommitSpec): Promise<string> {
    if (spec.parents.length > 1) throw new HelperError('GitLab makes no merge commits through its API', { status: 500, code: 'unsupported' });
    const shas = [...spec.changes.values()].flatMap((c) => (c && typeof c === 'object' && !(c instanceof Uint8Array) ? [c.sha] : []));
    const blobs = shas.length ? await this.blobs(shas, spec.parents[0]) : new Map<string, Uint8Array>();
    const actions: Json[] = [];
    for (const [path, c] of spec.changes) {
      if (c === null) {
        if (spec.exists(path)) actions.push({ action: 'delete', file_path: path });
        continue;
      }
      const bytes = typeof c === 'string' ? utf8.encode(c) : c instanceof Uint8Array ? c : blobs.get(c.sha)!;
      const action = spec.exists(path) ? 'update' : 'create';
      if (isText(bytes)) actions.push({ action, file_path: path, content: new TextDecoder().decode(bytes) });
      else actions.push({ action, file_path: path, content: bytesToBase64(bytes), encoding: 'base64' });
    }
    // GitLab's commit API cannot make the commit conditional on the branch's tip: the tip is checked
    // just before (a writer who moved it since the change was read is refused), and the commit is not
    // retried, as a second one would apply the edits again on top of the first.
    if (!spec.create && !spec.force) {
      const tip = await this.branchSha(spec.branch);
      if (tip !== spec.parents[0]) {
        throw new HelperError(`"${spec.branch}" moved on in the git hosting: reload the change and try again`, {
          status: 409,
          code: 'push-failed',
          detail: `the branch is at ${tip ?? '(deleted)'}, the change was read at ${spec.parents[0]}`,
        });
      }
    }
    const body: Json = { branch: spec.branch, commit_message: spec.message, actions };
    if (spec.create || spec.force) {
      body.start_sha = spec.parents[0];
      if (spec.force) body.force = true;
    }
    const c = (await this.req('POST', `${this.project}/repository/commits`, body))!;
    return c.id as string;
  }
}

export function remoteRepoOf(api: HostingApi, options: { graphql?: string } = {}): RemoteRepo {
  return api.info.kind === 'github' ? new GitHubRepo(api, options.graphql) : new GitLabRepo(api);
}
