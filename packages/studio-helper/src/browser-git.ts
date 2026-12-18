/**
 * BrowserGit: the Studio helper's operations without the helper and
 * without git. The page downloads the files the Studio reads of a branch
 * through the GitHub or GitLab API into its own storage (LightningFS in
 * IndexedDB), edits them there, and commits them through the same API with
 * the editor's token: no proxy, no installed git, no local process.
 *
 * It keeps the helper's semantics (workspace.ts, git.ts): main is changed
 * only through a review request, a commit is made only on a change branch,
 * and merging main into a change resolves meta.json field by field, with the
 * same Conflicts (merge.ts). A commit goes straight to the git hosting
 * (there is nothing to push). Assets are written only to an asset folder in
 * the repository: a bucket needs the helper's cloud credentials.
 */
import {
  CONFIG_FILE,
  findBinaryFiles,
  isConfigFile,
  joinPath,
  MemoryFileSystem,
  OLD_CONFIG_FILE,
  readConfig,
  relationsDirOf,
  trimTrailingSlashes,
  type FoligraphConfig,
} from '@foligraph/core';
import type {
  AssetUploaded,
  ChangeFiles,
  ChangeState,
  ChangeSummary,
  CommitRequest,
  CommitResult,
  Conflict,
  HostingKind,
  ResolveRequest,
  ReviewRequest,
  Session,
  SubmitRequest,
} from './api.js';
import { HelperError } from './errors.js';
import { HostingApi, parseRemoteUrl, type FetchLike, type HostingInfo, type ReviewRequestSummary } from './hosting-api.js';
import { applyPicks, assertRepoPath, autoMerge, conflictsOfFile, validateChangeName, type Stages } from './merge.js';
import { remoteRepoOf, type FileChange, type RemoteRepo } from './remote-repo.js';
import { removeTree, STATE_DIR, TreeFileSystem, type StoreFs } from './tree-fs.js';

export interface BrowserGitOptions {
  /** The file system the files live in (LightningFS in the browser). */
  fs: StoreFs;
  /** Their folder in it. */
  dir: string;
  /** The repository's URL on GitHub or GitLab. */
  url: string;
  /** The editor's token for the hosting API. */
  token: string;
  /** GitHub or GitLab, for a self-hosted instance whose host name says neither. */
  hostingKind?: HostingKind;
  /** fetch for the hosting API (tests). */
  fetch?: FetchLike;
  /** The hosting API's base URL (tests, self-hosted). */
  apiBase?: string;
  /** GitHub's GraphQL endpoint (default: next to the REST API). */
  graphql?: string;
  /** Download progress. */
  onProgress?: (p: { phase: string; loaded: number; total?: number }) => void;
}

/** A file's result in a merge of main: an existing blob, a merged text, or deleted. */
type Decided = { o?: string; t?: string; value: { sha: string } | { text: string } | { delete: true } };

interface MergeState {
  branch: string;
  ours: string;
  theirs: string;
  message: string;
  /** Every file that differs between ours and theirs, with its result (conflicts: once resolved). */
  decided: Record<string, Decided>;
  /** The conflicts without a resolution yet, with their three versions. */
  files: Record<string, Stages>;
}

interface State {
  url: string;
  main: string;
  branch: string;
  /** The commit the files are of. */
  head: string;
  /** The files kept here as they are in head: path → blob sha. */
  files: Record<string, string>;
  merge?: MergeState;
}

const stateOf = (rr: ReviewRequestSummary | undefined | null): ChangeState =>
  !rr ? 'draft' : rr.state === 'open' ? 'in-review' : rr.state === 'merged' ? 'merged' : 'closed';

const utf8 = new TextEncoder();
const text = (b: Uint8Array) => new TextDecoder().decode(b);

/** The git blob id of some bytes (sha-1 of "blob <size>\0" and the bytes). */
export async function blobSha(content: string | Uint8Array): Promise<string> {
  const bytes = typeof content === 'string' ? utf8.encode(content) : content;
  const head = utf8.encode(`blob ${bytes.length}\0`);
  const all = new Uint8Array(head.length + bytes.length);
  all.set(head);
  all.set(bytes, head.length);
  const d = new Uint8Array(await crypto.subtle.digest('SHA-1', all));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The paths the Studio reads (and so keeps here) by a configuration. */
function keeperOf(config: FoligraphConfig): (path: string) => boolean {
  const dirs = [config.contentDir, config.typesDir, relationsDirOf(config), config.viewsDir, assetFolderOf(config) ?? '']
    .map((d) => joinPath(d))
    .filter(Boolean)
    .map((d) => `${d}/`);
  return (p) => isConfigFile(p) || dirs.some((d) => p.startsWith(d));
}

/** The asset folder in the repository, if assets.store names one (a bucket is not written from a page). */
function assetFolderOf(config: FoligraphConfig): string | null {
  const store = config.assets?.store;
  if (!store || /^[a-z][a-z0-9+.-]*:/i.test(store)) return null;
  const p = joinPath(store);
  return p && !store.startsWith('/') && !store.split('/').includes('..') ? p : null;
}

async function configOf(textOf: (file: string) => Promise<string | null>): Promise<FoligraphConfig> {
  const t = (await textOf(CONFIG_FILE)) ?? (await textOf(OLD_CONFIG_FILE));
  try {
    return await readConfig(new MemoryFileSystem(t === null ? {} : { [CONFIG_FILE]: t }));
  } catch (e) {
    throw new HelperError(`${CONFIG_FILE} is not valid JSON there: ${(e as Error).message}`, { status: 409, code: 'config' });
  }
}

export class BrowserGit {
  readonly fs: StoreFs;
  readonly dir: string;
  readonly files: TreeFileSystem;
  readonly url: string;
  readonly info: HostingInfo;
  readonly hosting: HostingApi;
  readonly repo: RemoteRepo;
  private readonly options: BrowserGitOptions;
  private state: State;
  private config: FoligraphConfig | undefined;
  private readonly cache = new Map<string, Uint8Array>();

  private constructor(options: BrowserGitOptions, info: HostingInfo, state: State) {
    this.options = options;
    this.fs = options.fs;
    this.dir = trimTrailingSlashes(options.dir);
    this.files = new TreeFileSystem(options.fs, this.dir);
    this.url = options.url;
    this.info = info;
    this.state = state;
    this.hosting = BrowserGit.api(options, info);
    this.repo = remoteRepoOf(this.hosting, options.graphql ? { graphql: options.graphql } : {});
  }

  private static api(options: BrowserGitOptions, info: HostingInfo): HostingApi {
    return new HostingApi(info, {
      token: options.token,
      userAgent: null,
      signInHint: 'open the repository again with a token',
      ...(options.fetch ? { fetch: options.fetch } : {}),
      ...(options.apiBase ? { apiBase: options.apiBase } : {}),
    });
  }

  private static statePath(dir: string) {
    return `${trimTrailingSlashes(dir)}/${STATE_DIR}/state.json`;
  }

  /** Whether the repository's files are in the folder already. */
  static async isDownloaded(fs: StoreFs, dir: string): Promise<boolean> {
    try {
      await fs.promises.stat(BrowserGit.statePath(dir));
      return true;
    } catch {
      return false;
    }
  }

  /** Opens the files kept in the folder, downloading main's first if there are none. */
  static async open(options: BrowserGitOptions): Promise<BrowserGit> {
    const info = parseRemoteUrl(options.url, options.hostingKind);
    if (!info) throw new HelperError(`"${options.url}" is not a GitHub or GitLab repository`, { code: 'invalid-request' });
    if (!options.token?.trim()) throw new HelperError(`A token for ${info.host} is required`, { status: 401, code: 'no-token' });
    const dir = trimTrailingSlashes(options.dir);
    let state: State | null = null;
    try {
      state = JSON.parse((await options.fs.promises.readFile(BrowserGit.statePath(dir), 'utf8')) as string) as State;
    } catch {
      // not downloaded yet
    }
    if (state) return new BrowserGit({ ...options, dir }, info, state);
    const repo = remoteRepoOf(BrowserGit.api(options, info), options.graphql ? { graphql: options.graphql } : {});
    const main = await repo.defaultBranch();
    const head = await repo.branchSha(main);
    if (!head) throw new HelperError(`The repository has no branch "${main}" yet`, { status: 409, code: 'empty-repository' });
    const bg = new BrowserGit({ ...options, dir }, info, { url: options.url, main, branch: main, head, files: {} });
    try {
      await new TreeFileSystem(options.fs, '').mkdir(dir);
      await bg.syncTo(head, { force: true });
    } catch (e) {
      await removeTree(options.fs.promises, dir).catch(() => undefined);
      throw e;
    }
    return bg;
  }

  get mainBranch(): string {
    return this.state.main;
  }

  get label(): string {
    return `${this.info.host}/${this.info.owner}/${this.info.repo}`;
  }

  // ---------- the files kept here ----------

  private async save(): Promise<void> {
    await this.files.mkdir(STATE_DIR).catch(() => undefined);
    const p = BrowserGit.statePath(this.dir);
    await new TreeFileSystem(this.fs, '').mkdir(p.slice(0, p.lastIndexOf('/')));
    await this.fs.promises.writeFile(p, JSON.stringify(this.state), 'utf8');
  }

  async readConfig(): Promise<FoligraphConfig> {
    try {
      this.config = await readConfig(this.files);
    } catch {
      // keep the last readable one
    }
    return this.config ?? (await readConfig(new MemoryFileSystem({})));
  }

  async branchPrefix(): Promise<string> {
    return (await this.readConfig()).branchPrefix ?? 'change/';
  }

  async currentBranch(): Promise<string> {
    return this.state.branch;
  }

  private async nameOf(branch: string): Promise<string | null> {
    const prefix = await this.branchPrefix();
    return branch.startsWith(prefix) ? branch.slice(prefix.length) : null;
  }

  private async branchOf(name: string): Promise<string> {
    validateChangeName(name);
    return (await this.branchPrefix()) + name;
  }

  /** Every file here: path → its bytes. */
  private async workingFiles(): Promise<Map<string, Uint8Array>> {
    const out = new Map<string, Uint8Array>();
    const walk = async (rel: string) => {
      let names: string[];
      try {
        names = await this.fs.promises.readdir(rel ? `${this.dir}/${rel}` : this.dir);
      } catch {
        return;
      }
      for (const name of names) {
        if (!rel && name === STATE_DIR) continue;
        const p = rel ? `${rel}/${name}` : name;
        const s = await this.fs.promises.stat(`${this.dir}/${p}`);
        if (s.isDirectory()) await walk(p);
        else out.set(p, await this.files.readBytes(p));
      }
    };
    await walk('');
    return out;
  }

  /** Files edited since the last commit (only below `paths`, if given), with their bytes; null: deleted. */
  async changed(paths?: string[]): Promise<Map<string, Uint8Array | null>> {
    const under = (f: string) => !paths || paths.some((p) => f === p || f.startsWith(`${trimTrailingSlashes(p)}/`));
    const here = await this.workingFiles();
    const out = new Map<string, Uint8Array | null>();
    for (const [f, bytes] of here) if (under(f) && this.state.files[f] !== (await blobSha(bytes))) out.set(f, bytes);
    for (const f of Object.keys(this.state.files)) if (under(f) && !here.has(f)) out.set(f, null);
    return out;
  }

  /** Blobs by sha: from memory, from the unedited files here, else downloaded. */
  private async blobs(shas: string[], at: string): Promise<Map<string, Uint8Array>> {
    const out = new Map<string, Uint8Array>();
    const want = new Set(shas.filter((s) => !this.cache.has(s)));
    if (want.size) {
      for (const [path, sha] of Object.entries(this.state.files)) {
        if (!want.has(sha)) continue;
        try {
          const b = await this.files.readBytes(path);
          if ((await blobSha(b)) === sha) {
            this.cache.set(sha, b);
            want.delete(sha);
          }
        } catch {
          // deleted here
        }
      }
    }
    if (want.size) for (const [sha, b] of await this.repo.blobs([...want], at)) this.cache.set(sha, b);
    for (const s of shas) {
      const b = this.cache.get(s);
      if (b) out.set(s, b);
    }
    return out;
  }

  /**
   * Makes the files here those of a commit (the ones the Studio reads). Edits
   * are kept, unless `force`; an edited file the commit changes is refused.
   */
  private async syncTo(commit: string, opts: { force?: boolean; tree?: Map<string, string>; branch?: string } = {}): Promise<void> {
    const tree = opts.tree ?? (await this.repo.tree(commit));
    const configText = async (f: string) => {
      const sha = tree.get(f);
      return sha ? text((await this.blobs([sha], commit)).get(sha)!) : null;
    };
    const keep = keeperOf(await configOf(configText));
    const target = new Map([...tree].filter(([p]) => keep(p)));
    const edited = opts.force ? new Map<string, Uint8Array | null>() : await this.changed();
    for (const p of edited.keys()) {
      if (target.get(p) !== this.state.files[p]) {
        throw new HelperError(`"${p}" was edited here and differs there: commit or undo the edit first`, { status: 409, code: 'checkout-failed' });
      }
    }
    const fetch = [...target].filter(([p, sha]) => (opts.force || this.state.files[p] !== sha) && !edited.has(p));
    let done = 0;
    this.options.onProgress?.({ phase: 'Downloading', loaded: 0, total: fetch.length });
    const bytes = await this.blobs(
      fetch.map(([, s]) => s),
      commit,
    );
    for (const [p, sha] of fetch) {
      await this.files.writeBytes(p, bytes.get(sha)!);
      this.options.onProgress?.({ phase: 'Downloading', loaded: ++done, total: fetch.length });
    }
    for (const p of Object.keys(this.state.files)) if (!target.has(p) && !edited.has(p)) await removeTree(this.fs.promises, `${this.dir}/${p}`);
    if (opts.force) {
      // Files made here that the commit does not have go too.
      for (const p of (await this.workingFiles()).keys()) if (!target.has(p)) await removeTree(this.fs.promises, `${this.dir}/${p}`);
    }
    this.state.files = Object.fromEntries(target);
    this.state.head = commit;
    if (opts.branch) this.state.branch = opts.branch;
    this.config = undefined;
    await this.save();
  }

  private async remoteSha(branch: string): Promise<string> {
    const sha = await this.repo.branchSha(branch);
    if (!sha) throw new HelperError(`The branch "${branch}" no longer exists`, { status: 404, code: 'branch-gone' });
    return sha;
  }

  // ---------- session ----------

  async session(): Promise<Session> {
    const config = await this.readConfig();
    const dirty = await this.changed().then((c) => c.size > 0, () => false);
    return {
      root: this.label,
      branch: this.state.branch,
      mainBranch: this.mainBranch,
      branchPrefix: config.branchPrefix ?? 'change/',
      hosting: { ...this.info },
      hostingToken: true,
      assets: !!assetFolderOf(config),
      dirty,
    };
  }

  // ---------- changes ----------

  private summary(name: string, branch: string, ahead: number, rr: ReviewRequestSummary | undefined | null): ChangeSummary {
    // There is no local branch: a change is here while its branch exists in the git hosting.
    const s: ChangeSummary = { name, branch, state: stateOf(rr), local: true, ahead };
    if (rr) s.reviewRequest = { number: rr.number, url: rr.url, state: rr.state };
    return s;
  }

  async listChanges(): Promise<ChangeSummary[]> {
    const prefix = await this.branchPrefix();
    const [branches, rrs, main] = await Promise.all([
      this.repo.branches(prefix),
      this.hosting.listReviewRequests(prefix).catch(() => new Map<string, ReviewRequestSummary>()),
      this.repo.branchSha(this.mainBranch),
    ]);
    const out: ChangeSummary[] = [];
    for (const [branch, sha] of [...branches].sort(([a], [b]) => a.localeCompare(b))) {
      out.push(this.summary(branch.slice(prefix.length), branch, main ? await this.repo.ahead(main, sha) : 0, rrs.get(branch)));
    }
    return out;
  }

  async startChange(name: string): Promise<ChangeSummary> {
    const branch = await this.branchOf(name);
    if (await this.repo.branchSha(branch)) throw new HelperError(`The change "${name}" already exists`, { status: 409, code: 'exists' });
    const main = await this.remoteSha(this.mainBranch);
    await this.repo.createBranch(branch, main);
    if (this.state.head === main) {
      this.state.branch = branch;
      await this.save();
    } else await this.syncTo(main, { branch });
    return this.summary(name, branch, 0, null);
  }

  async checkout(branch: string): Promise<Session> {
    if (typeof branch !== 'string' || !branch) throw new HelperError('A branch is required', { code: 'invalid-request' });
    const name = await this.nameOf(branch);
    if (branch !== this.mainBranch && !name) {
      throw new HelperError(`Only "${this.mainBranch}" and change branches (${await this.branchPrefix()}*) can be checked out`, { code: 'invalid-branch' });
    }
    if (name) validateChangeName(name);
    if (this.state.merge) throw new HelperError('A merge with main is in progress: resolve its conflicts first', { status: 409, code: 'conflict' });
    const sha = await this.repo.branchSha(branch);
    if (!sha) throw new HelperError(`The branch "${branch}" does not exist`, { status: 404, code: 'not-found' });
    if (sha !== this.state.head) await this.syncTo(sha, { branch });
    else if (branch !== this.state.branch) {
      this.state.branch = branch;
      await this.save();
    }
    return this.session();
  }

  async commit(req: CommitRequest): Promise<CommitResult> {
    if (!req || typeof req.message !== 'string' || !req.message.trim()) throw new HelperError('A commit message is required', { code: 'invalid-request' });
    const branch = this.state.branch;
    if (!(await this.nameOf(branch))) {
      throw new HelperError(`Edits are committed on a change, not on "${branch}": start a change first`, { status: 409, code: 'on-main' });
    }
    if (this.state.merge) throw new HelperError('A merge with main is in progress: resolve its conflicts first', { status: 409, code: 'conflict' });
    for (const p of req.paths ?? []) assertRepoPath(p);
    const folder = assetFolderOf(await this.readConfig());
    const changed = await this.changed(req.paths?.length ? [...req.paths, ...(folder ? [folder] : [])] : undefined);
    if (!changed.size) return { commit: null, pushed: false };
    const sha = await this.repo.commit({
      branch,
      message: req.message,
      parents: [this.state.head],
      changes: changed as Map<string, FileChange>,
      exists: (p) => p in this.state.files,
    });
    for (const [p, b] of changed) {
      if (b) this.state.files[p] = await blobSha(b);
      else delete this.state.files[p];
    }
    this.state.head = sha;
    await this.save();
    return { commit: sha, pushed: true };
  }

  /** What the Studio reads, as it is on a change or in the version the change began from. */
  async changeFiles(name: string, at: 'base' | 'head'): Promise<ChangeFiles> {
    const branch = await this.branchOf(name);
    const ref = await this.repo.branchSha(branch);
    if (!ref) throw new HelperError(`The branch "${branch}" no longer exists: the change cannot be shown`, { status: 404, code: 'branch-gone' });
    const base = await this.repo.mergeBase(await this.remoteSha(this.mainBranch), ref);
    if (!base) throw new HelperError('The change has nothing in common with the published version', { status: 409, code: 'no-merge-base' });
    const rev = at === 'base' ? base : ref;
    const [revTree, baseTree, refTree] = await Promise.all([this.repo.tree(rev), at === 'base' ? null : this.repo.tree(base), at === 'base' ? this.repo.tree(ref) : null]);
    const tBase = baseTree ?? revTree;
    const tRef = refTree ?? revTree;
    const config = await configOf(async (f) => {
      const sha = revTree.get(f);
      return sha ? text((await this.blobs([sha], rev)).get(sha)!) : null;
    });
    const dirs = [config.contentDir, config.typesDir, relationsDirOf(config), config.viewsDir].map((d) => joinPath(d)).filter(Boolean).map((d) => `${d}/`);
    const read = (file: string) => isConfigFile(file) || (/\.(json|md)$/i.test(file) && dirs.some((d) => file.startsWith(d)));
    const wanted = [...revTree].filter(([p]) => read(p));
    const bytes = await this.blobs(
      wanted.map(([, s]) => s),
      rev,
    );
    const files = Object.fromEntries(wanted.map(([p, s]) => [p, text(bytes.get(s)!)]));
    const differing = new Set<string>();
    for (const p of new Set([...tBase.keys(), ...tRef.keys()])) if (tBase.get(p) !== tRef.get(p)) differing.add(p);
    if (this.state.branch === branch) for (const p of (await this.changed()).keys()) differing.add(p);
    return { files, other: [...differing].filter((file) => isConfigFile(file) || !read(file)) };
  }

  async submit(name: string, req: SubmitRequest): Promise<ReviewRequest> {
    const branch = await this.branchOf(name);
    if (!req || typeof req.title !== 'string' || !req.title.trim()) throw new HelperError('A title is required', { code: 'invalid-request' });
    if (!(await this.repo.branchSha(branch))) throw new HelperError(`The change "${name}" does not exist`, { status: 404, code: 'not-found' });
    const existing = await this.hosting.findReviewRequest(branch);
    if (existing?.state === 'open') return this.hosting.getReviewRequest(existing.number);
    return this.hosting.openReviewRequest({ branch, base: this.mainBranch, title: req.title.trim(), ...(req.body ? { body: req.body } : {}) });
  }

  async review(name: string): Promise<ReviewRequest | null> {
    const rr = await this.hosting.findReviewRequest(await this.branchOf(name));
    return rr ? this.hosting.getReviewRequest(rr.number) : null;
  }

  private async requireReviewRequest(name: string) {
    const branch = await this.branchOf(name);
    const rr = await this.hosting.findReviewRequest(branch);
    if (!rr) throw new HelperError(`The change "${name}" has no review request`, { status: 404, code: 'no-review-request' });
    return { rr, branch };
  }

  /** Leaves a change that is gone: back to main as it is now (the change's edits here are dropped). */
  private async leave(branch: string): Promise<void> {
    if (this.state.branch !== branch) return;
    delete this.state.merge;
    await this.syncTo(await this.remoteSha(this.mainBranch), { force: true, branch: this.mainBranch });
  }

  async merge(name: string): Promise<ReviewRequest> {
    const { rr, branch } = await this.requireReviewRequest(name);
    if (rr.state !== 'open') throw new HelperError(`The review request of "${name}" is ${rr.state}`, { status: 409, code: rr.state === 'merged' ? 'merged' : 'closed' });
    const merged = await this.hosting.merge(rr.number, branch);
    await this.leave(branch);
    return merged;
  }

  async discard(name: string): Promise<{ ok: true }> {
    const branch = await this.branchOf(name);
    const [rr, sha] = await Promise.all([this.hosting.findReviewRequest(branch), this.repo.branchSha(branch)]);
    if (!sha && !rr) throw new HelperError(`The change "${name}" does not exist`, { status: 404, code: 'not-found' });
    if (rr?.state === 'merged') throw new HelperError(`The change "${name}" is merged already`, { status: 409, code: 'merged' });
    if (rr?.state === 'open') await this.hosting.close(rr.number);
    if (sha) await this.hosting.deleteBranch(branch);
    await this.leave(branch);
    return { ok: true };
  }

  async reopen(name: string): Promise<ReviewRequest> {
    const { rr, branch } = await this.requireReviewRequest(name);
    if (rr.state === 'open') return this.hosting.getReviewRequest(rr.number);
    if (rr.state === 'merged') throw new HelperError(`The change "${name}" is merged`, { status: 409, code: 'merged' });
    if (!(await this.repo.branchSha(branch))) {
      throw new HelperError(`The change "${name}" cannot be reopened: its branch "${branch}" no longer exists`, { status: 409, code: 'branch-gone' });
    }
    return this.hosting.reopen(rr.number);
  }

  // ---------- merging main into a change ----------

  /**
   * Merges main into the change: files changed on one side only are taken
   * from it, meta.json changed on both sides is merged field by field, and
   * what still changed on both sides is a conflict, kept until resolve().
   */
  async update(name: string): Promise<CommitResult> {
    const branch = await this.branchOf(name);
    if (this.state.merge?.branch === branch) return { commit: null, pushed: false, conflicts: await this.conflicts(name) };
    if (this.state.branch !== branch) await this.checkout(branch);
    if ((await this.changed()).size) throw new HelperError('Commit or discard the uncommitted edits first', { status: 409, code: 'dirty' });
    const ours = await this.remoteSha(branch);
    if (ours !== this.state.head) await this.syncTo(ours);
    const theirs = await this.remoteSha(this.mainBranch);
    const base = await this.repo.mergeBase(ours, theirs);
    if (base === theirs) return { commit: null, pushed: false };
    const [tB, tO, tT] = await Promise.all([base ? this.repo.tree(base) : Promise.resolve(new Map<string, string>()), this.repo.tree(ours), this.repo.tree(theirs)]);
    const contentDir = (await this.readConfig()).contentDir;

    const decided: Record<string, Decided> = {};
    const both: string[] = [];
    for (const p of new Set([...tO.keys(), ...tT.keys()])) {
      const b = tB.get(p);
      const o = tO.get(p);
      const t = tT.get(p);
      if (o === t) continue;
      const side = { ...(o ? { o } : {}), ...(t ? { t } : {}) };
      if (b === o) decided[p] = { ...side, value: t ? { sha: t } : { delete: true } };
      else if (b === t) decided[p] = { ...side, value: o ? { sha: o } : { delete: true } };
      else both.push(p);
    }
    const files: Record<string, Stages> = {};
    if (both.length) {
      const shas = both.flatMap((p) => [tB.get(p), tO.get(p), tT.get(p)]).filter((s): s is string => !!s);
      const bytes = await this.blobs(shas, theirs);
      const textOf = (s: string | undefined) => (s ? text(bytes.get(s)!) : null);
      for (const p of both) {
        const stages: Stages = { base: textOf(tB.get(p)), ours: textOf(tO.get(p)), theirs: textOf(tT.get(p)) };
        const merged = autoMerge(contentDir, p, stages);
        const o = tO.get(p);
        const t = tT.get(p);
        if (merged !== null) decided[p] = { ...(o ? { o } : {}), ...(t ? { t } : {}), value: { text: merged } };
        else files[p] = stages;
      }
    }
    const message = `Merge ${this.mainBranch} into ${branch}`;
    const merge: MergeState = { branch, ours, theirs, message, decided, files };
    await this.writeDecided(decided, theirs);
    if (Object.keys(files).length) {
      this.state.merge = merge;
      await this.save();
      return { commit: null, pushed: false, conflicts: await this.conflicts(name) };
    }
    return this.finishMerge(merge);
  }

  /** Writes the results of a merge here, for the files the Studio reads. */
  private async writeDecided(decided: Record<string, Decided>, at: string): Promise<void> {
    const keep = keeperOf(await this.readConfig());
    const entries = Object.entries(decided).filter(([p]) => keep(p) || p in this.state.files);
    const bytes = await this.blobs(
      entries.flatMap(([, d]) => ('sha' in d.value ? [d.value.sha] : [])),
      at,
    );
    for (const [p, d] of entries) {
      if ('delete' in d.value) await removeTree(this.fs.promises, `${this.dir}/${p}`);
      else await this.files.writeBytes(p, 'sha' in d.value ? bytes.get(d.value.sha)! : d.value.text);
    }
  }

  /**
   * Commits a merge whose every file has a result. GitHub: a merge commit
   * (the change, then main). GitLab, whose API makes no merge commit: one
   * commit on top of main with the change's result, the branch moved to it.
   */
  private async finishMerge(m: MergeState): Promise<CommitResult> {
    const changes = new Map<string, FileChange>();
    const onMain = !this.repo.mergeCommits;
    for (const [p, d] of Object.entries(m.decided)) {
      const from = onMain ? d.t : d.o;
      const v = d.value;
      if ('delete' in v) {
        if (from) changes.set(p, null);
      } else if ('sha' in v) {
        if (v.sha !== from) changes.set(p, { sha: v.sha });
      } else if ((await blobSha(v.text)) !== from) changes.set(p, v.text);
    }
    const sha = await this.repo.commit({
      branch: m.branch,
      message: m.message,
      parents: onMain ? [m.theirs] : [m.ours, m.theirs],
      changes,
      exists: (p) => !!(onMain ? m.decided[p]?.t : m.decided[p]?.o) || !(p in m.decided),
      ...(onMain ? { force: true } : {}),
    });
    delete this.state.merge;
    const keep = keeperOf(await this.readConfig());
    const tree = await this.repo.tree(sha);
    this.state.files = Object.fromEntries([...tree].filter(([p]) => keep(p)));
    this.state.head = sha;
    await this.save();
    return { commit: sha, pushed: true };
  }

  async conflicts(name: string): Promise<Conflict[]> {
    const branch = await this.branchOf(name);
    const m = this.state.merge;
    if (!m || m.branch !== branch || this.state.branch !== branch) return [];
    const contentDir = (await this.readConfig()).contentDir;
    return Object.keys(m.files)
      .sort()
      .flatMap((file) => conflictsOfFile(contentDir, file, m.files[file]!));
  }

  /** Writes the picked values, and commits the merge once nothing conflicts any more. */
  async resolve(name: string, req: ResolveRequest): Promise<CommitResult> {
    const branch = await this.branchOf(name);
    if (!req || !Array.isArray(req.resolutions)) throw new HelperError('resolutions are required', { code: 'invalid-request' });
    for (const r of req.resolutions) {
      if (!r || typeof r.file !== 'string' || typeof r.field !== 'string') throw new HelperError('Each resolution needs a file and a field', { code: 'invalid-request' });
    }
    if (this.state.branch !== branch) throw new HelperError(`Check out "${branch}" first`, { status: 409, code: 'not-checked-out' });
    const m = this.state.merge;
    if (!m || m.branch !== branch) throw new HelperError('No merge is in progress', { status: 409, code: 'no-merge' });
    for (const r of req.resolutions) if (!m.files[r.file]) throw new HelperError(`"${r.file}" has no conflict`, { code: 'invalid-request' });
    const [tO, tT] = [await this.repo.tree(m.ours), await this.repo.tree(m.theirs)];
    const now: Record<string, Decided> = {};
    for (const file of Object.keys(m.files)) {
      const picks = req.resolutions.filter((r) => r.file === file);
      if (!picks.length) continue;
      const out = applyPicks(file, picks, m.files[file]!);
      if ('open' in out) continue;
      const o = tO.get(file);
      const t = tT.get(file);
      now[file] = { ...(o ? { o } : {}), ...(t ? { t } : {}), value: 'delete' in out ? { delete: true } : { text: out.text } };
      delete m.files[file];
    }
    Object.assign(m.decided, now);
    await this.writeDecided(now, m.theirs);
    if (Object.keys(m.files).length) {
      await this.save();
      return { commit: null, pushed: false, conflicts: await this.conflicts(name) };
    }
    return this.finishMerge(m);
  }

  // ---------- assets ----------

  private async requireAssetFolder(): Promise<string> {
    const config = await this.readConfig();
    const store = config.assets?.store;
    if (!store) throw new HelperError('foligraph.config.json names no asset store (assets.store)', { status: 409, code: 'no-asset-store' });
    const folder = assetFolderOf(config);
    if (!folder) {
      throw new HelperError(`The asset store ${store} is reached with cloud credentials: upload through the Studio helper ("foligraph studio")`, {
        status: 409,
        code: 'asset-store-unavailable',
      });
    }
    return folder;
  }

  async uploadAsset(bytes: Uint8Array, name: string, contentType?: string): Promise<AssetUploaded> {
    const folder = await this.requireAssetFolder();
    if (!bytes.length) throw new HelperError('The file is empty', { code: 'invalid-request' });
    if ((await findBinaryFiles([name], async () => bytes)).length) {
      throw new HelperError('This repository keeps its assets in git, which takes only text files such as SVG. Set an S3 bucket as assets.store for photographs and other binary files', {
        status: 409,
        code: 'binary-in-git',
      });
    }
    const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const ext = (name.split(/[\\/]/).pop() ?? '').match(/\.([^.]+)$/)?.[1]?.toLowerCase().replace(/[^a-z0-9]/g, '') ?? '';
    const key = ext ? `${hash}.${ext}` : hash;
    const type = contentType && contentType !== 'application/octet-stream' ? contentType : ext === 'svg' ? 'image/svg+xml' : 'application/octet-stream';
    const path = `${folder}/${key}`;
    if (await this.files.exists(path)) return { key, size: bytes.length, contentType: type, existed: true };
    await this.files.writeBytes(path, bytes);
    return { key, size: bytes.length, contentType: type, existed: false };
  }

  async readAsset(key: string): Promise<Uint8Array> {
    if (!/^[0-9a-f]{64}(\.[a-z0-9]+)?$/.test(key)) throw new HelperError(`Invalid asset key "${key}"`, { code: 'invalid-request' });
    const folder = await this.requireAssetFolder();
    try {
      return await this.files.readBytes(`${folder}/${key}`);
    } catch {
      throw new HelperError(`The asset store has no ${key}`, { status: 404, code: 'not-found' });
    }
  }
}
