/**
 * Workspace: the operations of the Studio helper on one working copy —
 * session, changes and their review requests, conflicts, asset uploads —
 * independent of HTTP, so the MCP server offers exactly the same ones.
 */
import { CONFIG_FILE, isConfigFile, joinPath, OLD_CONFIG_FILE, MemoryFileSystem, readConfig, relationsDirOf, type FoligraphConfig } from '@foligraph/core';
import { NodeFileSystem } from '@foligraph/core/node';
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
import { AssetFolder } from './asset-folder.js';
import { AssetUploader, type Assets, type S3Like } from './assets.js';
import { HelperError } from './errors.js';
import { GitService, validateChangeName } from './git.js';
import { HostingClient, type ExecLike, type FetchLike, type ReviewRequestSummary } from './hosting.js';

export interface WorkspaceOptions {
  root: string;
  /** The main branch (default "main"). */
  mainBranch?: string;
  /** fetch for the hosting API (tests). */
  fetch?: FetchLike;
  /** Runs gh / glab for the token lookup (tests). */
  exec?: ExecLike;
  env?: NodeJS.ProcessEnv;
  /** A hosting token to use instead of looking one up. */
  hostingToken?: string | null;
  /** GitHub or GitLab, for a self-hosted instance whose host name says neither (default: env FOLIGRAPH_GIT_HOSTING). */
  hostingKind?: HostingKind;
  /** A hosting client to use instead of one made from the origin URL (null: none). */
  hosting?: HostingClient | null;
  /** An S3 client for asset uploads instead of one from the editor's AWS credentials (tests). */
  s3Client?: S3Like;
  /** Checks that AWS credentials resolve (tests). */
  credentialsCheck?: () => Promise<boolean>;
}

const stateOf = (rr: ReviewRequestSummary | undefined | null): ChangeState =>
  !rr ? 'draft' : rr.state === 'open' ? 'in-review' : rr.state === 'merged' ? 'merged' : 'closed';

export class Workspace {
  readonly root: string;
  readonly fs: NodeFileSystem;
  readonly git: GitService;
  private config: FoligraphConfig;
  private readonly options: WorkspaceOptions;
  private hostingCache: { url: string | null; client: HostingClient | null } | undefined;
  private assetsCache: { store: string; uploader: Assets; ok?: boolean; at?: number } | undefined;

  private constructor(options: WorkspaceOptions, config: FoligraphConfig) {
    this.options = options;
    this.fs = new NodeFileSystem(options.root);
    this.root = this.fs.root;
    this.config = config;
    this.git = new GitService(this.root, {
      mainBranch: options.mainBranch ?? 'main',
      branchPrefix: config.branchPrefix ?? 'change/',
      contentDir: config.contentDir,
    });
  }

  static async open(options: WorkspaceOptions): Promise<Workspace> {
    const fs = new NodeFileSystem(options.root);
    let config: FoligraphConfig;
    try {
      config = await readConfig(fs);
    } catch (e) {
      throw new HelperError(`foligraph.config.json is not valid JSON: ${(e as Error).message}`, { status: 500, code: 'config' });
    }
    return new Workspace(options, config);
  }

  /** foligraph.config.json as it is now (it may differ between branches). */
  async readConfig(): Promise<FoligraphConfig> {
    try {
      this.config = await readConfig(this.fs);
    } catch {
      // keep the last readable one
    }
    return this.config;
  }

  get mainBranch(): string {
    return this.git.mainBranch;
  }

  // ---------- hosting and assets ----------

  /** The hosting client of the origin remote, or null if it is not on GitHub or GitLab. */
  async hosting(): Promise<HostingClient | null> {
    if (this.options.hosting !== undefined) return this.options.hosting;
    const url = await this.git.remoteUrl();
    if (this.hostingCache && this.hostingCache.url === url) return this.hostingCache.client;
    const env = this.options.env ?? process.env;
    const kindEnv = env.FOLIGRAPH_GIT_HOSTING;
    const kind = this.options.hostingKind ?? (kindEnv === 'github' || kindEnv === 'gitlab' ? kindEnv : undefined);
    const client = url
      ? HostingClient.fromRemote(url, {
          ...(kind ? { kind } : {}),
          ...(this.options.fetch ? { fetch: this.options.fetch } : {}),
          ...(this.options.exec ? { exec: this.options.exec } : {}),
          ...(this.options.hostingToken !== undefined ? { token: this.options.hostingToken } : {}),
          env,
        })
      : null;
    this.hostingCache = { url, client };
    return client;
  }

  private async requireHosting(): Promise<HostingClient> {
    const h = await this.hosting();
    if (!h) {
      throw new HelperError('The remote "origin" is not on GitHub or GitLab (set FOLIGRAPH_GIT_HOSTING=github|gitlab for a self-hosted instance)', {
        status: 409,
        code: 'no-hosting',
      });
    }
    return h;
  }

  /** The asset store of foligraph.config.json, a bucket or a folder; null if none is configured. */
  async assets(): Promise<Assets | null> {
    const store = (await this.readConfig()).assets?.store;
    if (!store) return null;
    if (this.assetsCache?.store !== store) {
      this.assetsCache = {
        store,
        // A URL of another kind (https://…) is refused by AssetUploader, not taken for a folder.
        uploader:
          /^[a-z][a-z0-9+.-]+:\/\//i.test(store) && !store.startsWith('file://')
            ? new AssetUploader({
                store,
                ...(this.options.s3Client ? { client: this.options.s3Client } : {}),
                ...(this.options.credentialsCheck ? { credentialsCheck: this.options.credentialsCheck } : {}),
              })
            : new AssetFolder(store, this.root),
      };
    }
    return this.assetsCache.uploader;
  }

  private async assetsAvailable(): Promise<boolean> {
    const uploader = await this.assets();
    if (!uploader || !this.assetsCache) return false;
    const c = this.assetsCache;
    if (c.ok === undefined || (!c.ok && Date.now() - (c.at ?? 0) > 30_000)) {
      c.ok = await uploader.available();
      c.at = Date.now();
    }
    return c.ok;
  }

  async uploadAsset(bytes: Uint8Array, name: string, contentType?: string): Promise<AssetUploaded> {
    const uploader = await this.assets();
    if (!uploader) throw new HelperError('foligraph.config.json names no asset store (assets.store)', { status: 409, code: 'no-asset-store' });
    return uploader.upload(bytes, name, contentType);
  }

  /** A stored asset, for the Studio to show. */
  async readAsset(key: string): Promise<Uint8Array> {
    const bytes = await (await this.assets())?.read(key);
    if (!bytes) throw new HelperError(`The asset store has no ${key}`, { status: 404, code: 'not-found' });
    return bytes;
  }

  // ---------- session ----------

  async session(): Promise<Session> {
    const config = await this.readConfig();
    const isRepo = await this.git.isRepository();
    const hosting = isRepo ? await this.hosting() : null;
    const [branch, dirty, hostingToken, assets] = await Promise.all([
      isRepo ? this.git.currentBranch() : Promise.resolve(''),
      isRepo ? this.git.isDirty().catch(() => false) : Promise.resolve(false),
      hosting ? hosting.hasToken().catch(() => false) : Promise.resolve(false),
      this.assetsAvailable().catch(() => false),
    ]);
    return {
      root: this.root,
      branch,
      mainBranch: this.mainBranch,
      branchPrefix: config.branchPrefix ?? 'change/',
      hosting: hosting ? { ...hosting.info } : null,
      hostingToken,
      assets,
      dirty,
    };
  }

  // ---------- changes ----------

  private async reviewRequests(): Promise<Map<string, ReviewRequestSummary>> {
    const h = await this.hosting();
    if (!h || !(await h.hasToken().catch(() => false))) return new Map();
    try {
      return await h.listReviewRequests(this.git.branchPrefix);
    } catch {
      return new Map(); // offline: show the changes as git knows them
    }
  }

  private summary(name: string, local: boolean, ahead: number, rr: ReviewRequestSummary | undefined | null): ChangeSummary {
    const s: ChangeSummary = { name, branch: this.git.branchOf(name), state: stateOf(rr), local, ahead };
    if (rr) s.reviewRequest = { number: rr.number, url: rr.url, state: rr.state };
    return s;
  }

  async listChanges(): Promise<ChangeSummary[]> {
    await this.git.fetch();
    const [branches, rrs] = await Promise.all([this.git.listChangeBranches(), this.reviewRequests()]);
    return branches.map((b) => this.summary(b.name, b.local, b.ahead, rrs.get(b.branch)));
  }

  async startChange(name: string): Promise<ChangeSummary> {
    await this.git.startChange(name);
    return this.summary(name, true, await this.git.ahead(this.git.branchOf(name)), null);
  }

  async checkout(branch: string): Promise<Session> {
    if (typeof branch !== 'string' || !branch) throw new HelperError('A branch is required', { code: 'invalid-request' });
    await this.git.checkout(branch);
    return this.session();
  }

  /** Commits the working copy's edits on the current change branch and pushes them (main stays untouched). */
  async commit(req: CommitRequest): Promise<CommitResult> {
    if (!req || typeof req.message !== 'string') throw new HelperError('A commit message is required', { code: 'invalid-request' });
    const branch = await this.git.currentBranch();
    if (!branch) throw new HelperError('No branch is checked out', { status: 409, code: 'detached' });
    if (!this.git.nameOf(branch)) {
      throw new HelperError(`Edits are committed on a change, not on "${branch}": start a change first`, { status: 409, code: 'on-main' });
    }
    // Assets kept in a folder of the repository go with the entries that refer to them.
    const store = await this.assets();
    const folder = store instanceof AssetFolder ? store.repoPath : null;
    const commit = await this.git.commit(req.message, req.paths?.length && folder ? [...req.paths, folder] : req.paths);
    let pushed = false;
    if (req.push !== false && (await this.git.remoteUrl())) {
      await this.git.push(branch);
      pushed = true;
    }
    return { commit, pushed };
  }

  /** What the Studio reads, as it is on a change or in the version the change began from. */
  async changeFiles(name: string, at: 'base' | 'head'): Promise<ChangeFiles> {
    const branch = this.branchOf(name);
    const ref = await this.git.changeRef(branch);
    const base = await this.git.leftMainAt(ref);
    const rev = at === 'base' ? base : ref;
    const text = (await this.git.showFile(rev, CONFIG_FILE)) ?? (await this.git.showFile(rev, OLD_CONFIG_FILE));
    let config: FoligraphConfig;
    try {
      config = await readConfig(new MemoryFileSystem(text === null ? {} : { [CONFIG_FILE]: text }));
    } catch (e) {
      throw new HelperError(`${CONFIG_FILE} is not valid JSON there: ${(e as Error).message}`, { status: 409, code: 'config' });
    }
    const dirs = [config.contentDir, config.typesDir, relationsDirOf(config), config.viewsDir].map((d) => joinPath(d)).map((d) => d && `${d}/`);
    const read = (file: string) => isConfigFile(file) || (/\.(json|md)$/i.test(file) && dirs.some((d) => file.startsWith(d)));
    // Of the change that is checked out, what is not committed yet is a part too.
    const here = (await this.git.currentBranch()) === branch;
    const [files, differing] = await Promise.all([this.git.readFiles(rev, read), this.git.differing(base, here ? undefined : ref)]);
    return { files, other: differing.filter((file) => isConfigFile(file) || !read(file)) };
  }

  private branchOf(name: string): string {
    validateChangeName(name);
    return this.git.branchOf(name);
  }

  /** Pushes the change's branch and opens its review request (or returns the open one). */
  async submit(name: string, req: SubmitRequest): Promise<ReviewRequest> {
    const branch = this.branchOf(name);
    if (!req || typeof req.title !== 'string' || !req.title.trim()) {
      throw new HelperError('A title is required', { code: 'invalid-request' });
    }
    const hosting = await this.requireHosting();
    if (await this.git.localBranchExists(branch)) await this.git.push(branch);
    else if (!(await this.git.remoteBranchExists(branch))) {
      throw new HelperError(`The change "${name}" does not exist`, { status: 404, code: 'not-found' });
    }
    const existing = await hosting.findReviewRequest(branch);
    if (existing?.state === 'open') return hosting.getReviewRequest(existing.number);
    const rr = { branch, base: this.mainBranch, title: req.title.trim() } as { branch: string; base: string; title: string; body?: string };
    if (req.body) rr.body = req.body;
    return hosting.openReviewRequest(rr);
  }

  async review(name: string): Promise<ReviewRequest | null> {
    const branch = this.branchOf(name);
    const hosting = await this.hosting();
    if (!hosting) return null;
    const rr = await hosting.findReviewRequest(branch);
    return rr ? hosting.getReviewRequest(rr.number) : null;
  }

  private async requireReviewRequest(name: string): Promise<{ hosting: HostingClient; rr: ReviewRequestSummary; branch: string }> {
    const branch = this.branchOf(name);
    const hosting = await this.requireHosting();
    const rr = await hosting.findReviewRequest(branch);
    if (!rr) throw new HelperError(`The change "${name}" has no review request`, { status: 404, code: 'no-review-request' });
    return { hosting, rr, branch };
  }

  /** Removes the change's local branch (keeping uncommitted edits in a stash). */
  private async dropLocal(name: string, branch: string): Promise<void> {
    if ((await this.git.currentBranch()) === branch) await this.git.stash(`foligraph: edits of the change "${name}"`);
    await this.git.deleteLocalBranch(branch);
  }

  /** Merges the review request in the git hosting, deletes the branch there and here, and updates main. */
  async merge(name: string): Promise<ReviewRequest> {
    const { hosting, rr, branch } = await this.requireReviewRequest(name);
    if (rr.state !== 'open') {
      throw new HelperError(`The review request of "${name}" is ${rr.state}`, { status: 409, code: rr.state === 'merged' ? 'merged' : 'closed' });
    }
    const merged = await hosting.merge(rr.number, branch);
    await this.dropLocal(name, branch);
    await this.git.updateMain();
    return merged;
  }

  /** Closes the review request and deletes the change's branch in the git hosting and locally. */
  async discard(name: string): Promise<{ ok: true }> {
    const branch = this.branchOf(name);
    const local = await this.git.localBranchExists(branch);
    const hosting = await this.hosting();
    const rr = hosting && (await hosting.hasToken().catch(() => false)) ? await hosting.findReviewRequest(branch) : null;
    const remote = (await this.git.remoteUrl()) ? await this.git.remoteBranchExists(branch) : false;
    if (!local && !remote && !rr) throw new HelperError(`The change "${name}" does not exist`, { status: 404, code: 'not-found' });
    if (rr?.state === 'merged') throw new HelperError(`The change "${name}" is merged already`, { status: 409, code: 'merged' });
    if (rr?.state === 'open') await hosting!.close(rr.number);
    if (remote) await this.git.deleteRemoteBranch(branch);
    if (local) await this.dropLocal(name, branch);
    return { ok: true };
  }

  /** Reopens a closed review request; refused when its branch is gone (a discarded change stays closed). */
  async reopen(name: string): Promise<ReviewRequest> {
    const { hosting, rr, branch } = await this.requireReviewRequest(name);
    if (rr.state === 'open') return hosting.getReviewRequest(rr.number);
    if (rr.state === 'merged') throw new HelperError(`The change "${name}" is merged`, { status: 409, code: 'merged' });
    if (!(await this.git.remoteBranchExists(branch))) {
      throw new HelperError(`The change "${name}" cannot be reopened: its branch "${branch}" no longer exists`, {
        status: 409,
        code: 'branch-gone',
      });
    }
    return hosting.reopen(rr.number);
  }

  private async onBranch(name: string): Promise<string> {
    const branch = this.branchOf(name);
    if ((await this.git.currentBranch()) !== branch) await this.git.checkout(branch);
    return branch;
  }

  /** Merges main into the change's branch; stops on conflicts, else pushes. */
  async update(name: string): Promise<CommitResult> {
    const branch = await this.onBranch(name);
    const r = await this.git.update();
    if (r.conflicts.length) return { commit: null, pushed: false, conflicts: r.conflicts };
    let pushed = false;
    if (r.commit && (await this.git.remoteUrl())) {
      await this.git.push(branch);
      pushed = true;
    }
    return { commit: r.commit, pushed };
  }

  async conflicts(name: string): Promise<Conflict[]> {
    const branch = this.branchOf(name);
    if ((await this.git.currentBranch()) !== branch) return [];
    return this.git.conflicts();
  }

  /** Writes the picked values, commits the merge once nothing conflicts any more, and pushes. */
  async resolve(name: string, req: ResolveRequest): Promise<CommitResult> {
    const branch = this.branchOf(name);
    if (!req || !Array.isArray(req.resolutions)) throw new HelperError('resolutions are required', { code: 'invalid-request' });
    for (const r of req.resolutions) {
      if (!r || typeof r.file !== 'string' || typeof r.field !== 'string') {
        throw new HelperError('Each resolution needs a file and a field', { code: 'invalid-request' });
      }
    }
    if ((await this.git.currentBranch()) !== branch) {
      throw new HelperError(`Check out "${branch}" first`, { status: 409, code: 'not-checked-out' });
    }
    const r = await this.git.resolve(req.resolutions);
    if (r.remaining.length) return { commit: null, pushed: false, conflicts: r.remaining };
    let pushed = false;
    if (await this.git.remoteUrl()) {
      await this.git.push(branch);
      pushed = true;
    }
    return { commit: r.commit, pushed };
  }
}
