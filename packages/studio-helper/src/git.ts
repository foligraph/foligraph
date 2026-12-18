/**
 * GitService: runs the editor's own git (execFile, no shell) in the working
 * copy. Pushes go through the editor's SSH agent or credential helper; the
 * helper never sees a credential. git's own messages are passed on as
 * `HelperError.detail`, so the Studio shows what the git hosting said.
 */
import { execFile } from 'node:child_process';
import { promises as fsp } from 'node:fs';
import { join } from 'node:path';
import { trimTrailingSlashes } from '@foligraph/core';
import type { Conflict } from './api.js';
import { HelperError } from './errors.js';
import { applyPicks, assertRepoPath, autoMerge, conflictsOfFile, validateChangeName } from './merge.js';

export { assertRepoPath, RELATION_KEY, validateChangeName } from './merge.js';

export interface GitResult {
  stdout: string;
  stderr: string;
  code: number;
}

export interface GitOptions {
  mainBranch?: string;
  branchPrefix?: string;
  remote?: string;
  /** The content folder (foligraph.config.json contentDir), to name conflicting entries. */
  contentDir?: string;
  /** Timeout of one git command in ms (default 120 s). */
  timeoutMs?: number;
  /** The git executable (default "git"). */
  gitBinary?: string;
}

export interface ChangeBranch {
  name: string;
  branch: string;
  local: boolean;
  remote: boolean;
  ahead: number;
}

export interface MergeOutcome {
  /** The merge commit, or null when nothing was merged or it stopped on conflicts. */
  commit: string | null;
  conflicts: Conflict[];
}

export interface ResolveOutcome {
  commit: string | null;
  /** Conflicts still without a resolution. */
  remaining: Conflict[];
}

export interface Resolution {
  file: string;
  field: string;
  value: unknown;
}

export class GitService {
  readonly root: string;
  readonly mainBranch: string;
  readonly branchPrefix: string;
  readonly remote: string;
  readonly contentDir: string;
  private readonly timeoutMs: number;
  private readonly gitBinary: string;

  constructor(root: string, options: GitOptions = {}) {
    this.root = root;
    this.mainBranch = options.mainBranch ?? 'main';
    this.branchPrefix = options.branchPrefix ?? 'change/';
    this.remote = options.remote ?? 'origin';
    this.contentDir = trimTrailingSlashes(options.contentDir ?? 'content');
    this.timeoutMs = options.timeoutMs ?? 120_000;
    this.gitBinary = options.gitBinary ?? 'git';
  }

  // ---------- running git ----------

  /** Runs git and returns its output whatever the exit code. */
  run(args: string[], input?: string, encoding: BufferEncoding = 'utf8'): Promise<GitResult> {
    return new Promise((resolve, reject) => {
      const child = execFile(
        this.gitBinary,
        args,
        {
          cwd: this.root,
          encoding,
          maxBuffer: 256 * 1024 * 1024,
          timeout: this.timeoutMs,
          env: {
            ...process.env,
            // Never wait for a password prompt: the editor's SSH agent or credential helper answers, or git fails.
            GIT_TERMINAL_PROMPT: '0',
            GCM_INTERACTIVE: 'never',
          },
        },
        (error, stdout, stderr) => {
          if (error && typeof (error as NodeJS.ErrnoException).code === 'string') {
            const errno = (error as NodeJS.ErrnoException).code;
            if (errno === 'ENOENT') {
              reject(new HelperError('git is not installed or not on the PATH', { status: 500, code: 'no-git' }));
              return;
            }
          }
          const code = error ? (typeof error.code === 'number' ? error.code : 1) : 0;
          resolve({ stdout: String(stdout), stderr: String(stderr), code });
        },
      );
      if (input !== undefined) child.stdin?.end(input);
    });
  }

  /** Runs git and throws a HelperError carrying git's message if it fails. */
  async git(args: string[], errorInfo: { message?: string; code?: string; status?: number } = {}): Promise<string> {
    const r = await this.run(args);
    if (r.code !== 0) {
      throw new HelperError(errorInfo.message ?? `git ${args[0]} failed`, {
        status: errorInfo.status ?? 500,
        code: errorInfo.code ?? 'git',
        detail: (r.stderr || r.stdout).trim(),
      });
    }
    return r.stdout;
  }

  // ---------- state ----------

  async isRepository(): Promise<boolean> {
    try {
      return (await this.run(['rev-parse', '--is-inside-work-tree'])).stdout.trim() === 'true';
    } catch {
      return false;
    }
  }

  /** The checked-out branch ("" when HEAD is detached). */
  async currentBranch(): Promise<string> {
    const r = await this.run(['symbolic-ref', '--short', '-q', 'HEAD']);
    return r.code === 0 ? r.stdout.trim() : '';
  }

  async headSha(): Promise<string | null> {
    const r = await this.run(['rev-parse', '-q', '--verify', 'HEAD']);
    return r.code === 0 ? r.stdout.trim() : null;
  }

  /** Paths with uncommitted changes (porcelain status). */
  async changedPaths(): Promise<string[]> {
    const out = await this.git(['status', '--porcelain=v1', '-z', '--untracked-files=all']);
    const parts = out.split('\0').filter(Boolean);
    const paths: string[] = [];
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]!;
      const status = p.slice(0, 2);
      paths.push(p.slice(3));
      if (status[0] === 'R' || status[0] === 'C') i++; // the source path follows
    }
    return paths;
  }

  async isDirty(): Promise<boolean> {
    return (await this.changedPaths()).length > 0;
  }

  async remoteUrl(): Promise<string | null> {
    const r = await this.run(['remote', 'get-url', this.remote]);
    return r.code === 0 ? r.stdout.trim() : null;
  }

  async mergeInProgress(): Promise<boolean> {
    return (await this.run(['rev-parse', '-q', '--verify', 'MERGE_HEAD'])).code === 0;
  }

  branchOf(name: string): string {
    return this.branchPrefix + name;
  }

  nameOf(branch: string): string | null {
    return branch.startsWith(this.branchPrefix) ? branch.slice(this.branchPrefix.length) : null;
  }

  private async refExists(ref: string): Promise<boolean> {
    return (await this.run(['show-ref', '--verify', '--quiet', ref])).code === 0;
  }

  localBranchExists(branch: string): Promise<boolean> {
    return this.refExists(`refs/heads/${branch}`);
  }

  /**
   * Whether the branch exists in the remote. `online` asks the git hosting
   * (ls-remote); otherwise the last fetched remote-tracking branch is used.
   */
  async remoteBranchExists(branch: string, online = true): Promise<boolean> {
    if (!online) return this.refExists(`refs/remotes/${this.remote}/${branch}`);
    const r = await this.run(['ls-remote', '--exit-code', '--heads', this.remote, `refs/heads/${branch}`]);
    if (r.code === 0) return r.stdout.trim().length > 0;
    if (r.code === 2) return false;
    throw new HelperError(`Could not reach the remote "${this.remote}"`, { status: 502, code: 'remote-unreachable', detail: r.stderr.trim() });
  }

  /** Fetches the remote (best effort: false if there is none or it is unreachable). */
  async fetch(): Promise<boolean> {
    if (!(await this.remoteUrl())) return false;
    return (await this.run(['fetch', '--prune', this.remote])).code === 0;
  }

  /** The ref changes start from and are compared with: the remote's main if known, else the local main. */
  async baseRef(): Promise<string> {
    if (await this.refExists(`refs/remotes/${this.remote}/${this.mainBranch}`)) return `${this.remote}/${this.mainBranch}`;
    return this.mainBranch;
  }

  /** Commits of a branch (local, else its remote-tracking branch) not in main. */
  async ahead(branch: string): Promise<number> {
    const ref = (await this.localBranchExists(branch)) ? branch : `${this.remote}/${branch}`;
    const base = await this.baseRef();
    const r = await this.run(['rev-list', '--count', `${base}..${ref}`]);
    return r.code === 0 ? Number(r.stdout.trim()) || 0 : 0;
  }

  /** Change branches, local and remote (origin/change/*). */
  async listChangeBranches(): Promise<ChangeBranch[]> {
    const local = (await this.git(['for-each-ref', '--format=%(refname:short)', `refs/heads/${this.branchPrefix}`]))
      .split('\n')
      .filter(Boolean);
    const remotePrefix = `${this.remote}/`;
    const remote = (
      await this.git(['for-each-ref', '--format=%(refname:short)', `refs/remotes/${this.remote}/${this.branchPrefix}`])
    )
      .split('\n')
      .filter(Boolean)
      .map((b) => (b.startsWith(remotePrefix) ? b.slice(remotePrefix.length) : b));
    const branches = [...new Set([...local, ...remote])].sort();
    const out: ChangeBranch[] = [];
    for (const branch of branches) {
      const name = this.nameOf(branch);
      if (!name) continue;
      out.push({ name, branch, local: local.includes(branch), remote: remote.includes(branch), ahead: await this.ahead(branch) });
    }
    return out;
  }

  // ---------- changes ----------

  /** Starts a change: the branch change/<name> from main, checked out. Uncommitted edits move along. */
  async startChange(name: string): Promise<string> {
    validateChangeName(name);
    const branch = this.branchOf(name);
    await this.fetch();
    if ((await this.localBranchExists(branch)) || (await this.refExists(`refs/remotes/${this.remote}/${branch}`))) {
      throw new HelperError(`The change "${name}" already exists`, { status: 409, code: 'exists' });
    }
    const base = await this.baseRef();
    await this.git(['checkout', '--no-track', '-b', branch, base], {
      message: `Could not start the change "${name}"`,
      status: 409,
      code: 'checkout-failed',
    });
    return branch;
  }

  /** Switches to main or a change branch (a remote-only change branch is checked out tracking the remote). */
  async checkout(branch: string): Promise<void> {
    if (branch !== this.mainBranch && !this.nameOf(branch)) {
      throw new HelperError(`Only "${this.mainBranch}" and change branches (${this.branchPrefix}*) can be checked out`, {
        code: 'invalid-branch',
      });
    }
    if (this.nameOf(branch)) validateChangeName(this.nameOf(branch)!);
    await this.git(['switch', branch], { message: `Could not switch to "${branch}"`, status: 409, code: 'checkout-failed' });
  }

  /**
   * Commits the working copy's changes (only `paths`, if given) on the
   * current branch. Returns the commit, or null when there was nothing to commit.
   */
  async commit(message: string, paths?: string[]): Promise<string | null> {
    if (!message.trim()) throw new HelperError('A commit message is required', { code: 'invalid-request' });
    if (await this.mergeInProgress()) {
      throw new HelperError('A merge with main is in progress: resolve its conflicts first', { status: 409, code: 'conflict' });
    }
    if (paths && paths.length) {
      for (const p of paths) assertRepoPath(p);
      // Only the given paths: start from HEAD's index, then stage them (deletions included).
      await this.run(['reset', '-q']);
      for (const p of paths) {
        const r = await this.run(['add', '-A', '--', p]);
        if (r.code !== 0 && !/did not match any files/.test(r.stderr)) {
          throw new HelperError(`Could not stage "${p}"`, { status: 500, code: 'git', detail: r.stderr.trim() });
        }
      }
    } else {
      await this.git(['add', '-A']);
    }
    const staged = await this.run(['diff', '--cached', '--quiet']);
    if (staged.code === 0) return null;
    await this.git(['commit', '-q', '-m', message], { message: 'Could not commit', code: 'commit-failed' });
    return this.headSha();
  }

  /** Pushes a branch (default: the current one) with the editor's own git credentials. */
  async push(branch?: string): Promise<void> {
    const b = branch ?? (await this.currentBranch());
    if (!b) throw new HelperError('No branch is checked out', { status: 409, code: 'detached' });
    if (b === this.mainBranch) {
      throw new HelperError(`Pushing to "${this.mainBranch}" is not allowed: main changes only through a review request`, {
        status: 409,
        code: 'on-main',
      });
    }
    if (!(await this.remoteUrl())) throw new HelperError(`The working copy has no remote "${this.remote}"`, { status: 409, code: 'no-remote' });
    const r = await this.run(['push', '-u', this.remote, `refs/heads/${b}:refs/heads/${b}`]);
    if (r.code !== 0) {
      const detail = r.stderr.trim();
      // Not a fast forward: someone else pushed to the branch since. git never overwrites their commits
      // (no --force); the editor's commit stays in the working copy until the change is updated.
      if (/non-fast-forward|fetch first|\[rejected\]/i.test(detail)) {
        throw new HelperError(`"${b}" moved on in the git hosting: update the change and try again`, { status: 409, code: 'push-failed', detail });
      }
      const denied = /denied|not allowed|permission|forbidden|403|unauthori[sz]ed|authentication|protected branch|could not read from remote/i.test(detail);
      throw new HelperError(denied ? 'The git hosting rejected the push' : 'The push failed', {
        status: denied ? 403 : 502,
        code: denied ? 'push-denied' : 'push-failed',
        detail,
      });
    }
  }

  /**
   * Merges main into the current change branch. Conflicts whose fields
   * changed on only one side are resolved automatically; the rest are reported.
   */
  async update(): Promise<MergeOutcome> {
    const branch = await this.currentBranch();
    if (!this.nameOf(branch)) throw new HelperError('Check out a change branch first', { status: 409, code: 'not-a-change' });
    if (await this.mergeInProgress()) return { commit: null, conflicts: await this.conflicts() };
    if (await this.isDirty()) {
      throw new HelperError('Commit or discard the uncommitted edits first', { status: 409, code: 'dirty' });
    }
    await this.fetch();
    const base = await this.baseRef();
    const before = await this.headSha();
    const r = await this.run(['merge', '--no-ff', '--no-edit', '-m', `Merge ${this.mainBranch} into ${branch}`, base]);
    if (r.code === 0) {
      const after = await this.headSha();
      return { commit: after !== before ? after : null, conflicts: [] };
    }
    if (!(await this.mergeInProgress())) {
      throw new HelperError(`Could not merge ${this.mainBranch} into ${branch}`, { status: 409, code: 'merge-failed', detail: (r.stderr || r.stdout).trim() });
    }
    await this.autoResolve();
    const conflicts = await this.conflicts();
    if (!conflicts.length && !(await this.unmergedFiles()).length) {
      await this.git(['commit', '-q', '--no-edit'], { message: 'Could not commit the merge', code: 'commit-failed' });
      return { commit: await this.headSha(), conflicts: [] };
    }
    return { commit: null, conflicts };
  }

  async abortMerge(): Promise<void> {
    if (await this.mergeInProgress()) await this.git(['merge', '--abort']);
  }

  /** Files with unmerged stages, with the blob of each stage (1 base, 2 ours, 3 theirs). */
  private async unmerged(): Promise<Map<string, Partial<Record<1 | 2 | 3, string>>>> {
    const out = await this.git(['ls-files', '-u', '-z']);
    const files = new Map<string, Partial<Record<1 | 2 | 3, string>>>();
    for (const rec of out.split('\0').filter(Boolean)) {
      const tab = rec.indexOf('\t');
      const [, sha, stage] = rec.slice(0, tab).split(' ');
      const file = rec.slice(tab + 1);
      const stages = files.get(file) ?? {};
      stages[Number(stage) as 1 | 2 | 3] = sha!;
      files.set(file, stages);
    }
    return files;
  }

  async unmergedFiles(): Promise<string[]> {
    return [...(await this.unmerged()).keys()].sort();
  }

  private async blob(sha: string | undefined): Promise<string | null> {
    if (!sha) return null;
    const r = await this.run(['cat-file', 'blob', sha]);
    return r.code === 0 ? r.stdout : null;
  }

  private async stagesOf(stages: Partial<Record<1 | 2 | 3, string>>) {
    return {
      base: await this.blob(stages[1]),
      ours: await this.blob(stages[2]),
      theirs: await this.blob(stages[3]),
    };
  }

  /** Writes the field-level merge of meta.json files whose fields changed on one side only. */
  private async autoResolve(): Promise<void> {
    for (const [file, stages] of await this.unmerged()) {
      if (!file.endsWith('/meta.json')) continue;
      const text = autoMerge(this.contentDir, file, await this.stagesOf(stages));
      if (text !== null) {
        await fsp.writeFile(join(this.root, file), text, 'utf8');
        await this.git(['add', '--', file]);
      }
    }
  }

  /**
   * The conflicts of the merge in progress, by entry and field: a
   * conflicting meta.json gives one Conflict per field (and per relation,
   * "relations.<name>") changed on both sides, index.md the field "body",
   * any other file the field "".
   */
  async conflicts(): Promise<Conflict[]> {
    const out: Conflict[] = [];
    const unmerged = await this.unmerged();
    for (const file of [...unmerged.keys()].sort()) {
      out.push(...conflictsOfFile(this.contentDir, file, await this.stagesOf(unmerged.get(file)!)));
    }
    return out;
  }

  /**
   * Writes the picked values of conflicts, stages the files and, when no
   * conflict is left, commits the merge. A null value for a whole file or
   * a body deletes the file; for a field it removes the field.
   */
  async resolve(resolutions: Resolution[]): Promise<ResolveOutcome> {
    if (!(await this.mergeInProgress())) throw new HelperError('No merge is in progress', { status: 409, code: 'no-merge' });
    const unmerged = await this.unmerged();
    for (const r of resolutions) {
      if (!unmerged.has(r.file)) throw new HelperError(`"${r.file}" has no conflict`, { code: 'invalid-request' });
    }
    for (const [file, stages] of unmerged) {
      const picks = resolutions.filter((r) => r.file === file);
      if (!picks.length) continue;
      const out = applyPicks(file, picks, await this.stagesOf(stages));
      if ('delete' in out) await this.git(['rm', '-q', '--force', '--ignore-unmatch', '--', file]);
      else if ('text' in out) {
        await fsp.writeFile(join(this.root, file), out.text, 'utf8');
        await this.git(['add', '--', file]);
      } // else: keep the file unmerged until every field is picked
    }
    const remaining = await this.conflicts();
    if (remaining.length) return { commit: null, remaining };
    await this.git(['commit', '-q', '--no-edit'], { message: 'Could not commit the merge', code: 'commit-failed' });
    return { commit: await this.headSha(), remaining: [] };
  }

  /** Saves uncommitted edits (untracked files included) in a stash, leaving the working copy clean. */
  async stash(message: string): Promise<boolean> {
    if (!(await this.isDirty())) return false;
    await this.git(['stash', 'push', '--include-untracked', '-m', message]);
    return true;
  }

  /** Deletes a local branch, switching to main first if it is checked out. */
  async deleteLocalBranch(branch: string): Promise<void> {
    if (!(await this.localBranchExists(branch))) return;
    if ((await this.currentBranch()) === branch) await this.checkout(this.mainBranch);
    await this.git(['branch', '-D', branch], { message: `Could not delete the branch "${branch}"` });
  }

  /** Deletes a branch in the remote with the editor's git credentials (gone already is fine). */
  async deleteRemoteBranch(branch: string): Promise<void> {
    if (!(await this.remoteUrl())) return;
    const r = await this.run(['push', this.remote, '--delete', branch]);
    if (r.code !== 0 && !/remote ref does not exist|unable to delete .*: remote ref/i.test(r.stderr)) {
      throw new HelperError(`Could not delete the branch "${branch}" in the git hosting`, {
        status: 403,
        code: 'push-denied',
        detail: r.stderr.trim(),
      });
    }
    await this.run(['branch', '-D', '-r', `${this.remote}/${branch}`]);
  }

  /** Brings the local main up to date with the remote's main (fast-forward only, best effort). */
  async updateMain(): Promise<void> {
    if (!(await this.fetch())) return;
    const remoteMain = `${this.remote}/${this.mainBranch}`;
    if ((await this.currentBranch()) === this.mainBranch) await this.run(['merge', '--ff-only', remoteMain]);
    else await this.run(['fetch', this.remote, `${this.mainBranch}:${this.mainBranch}`]);
  }

  /** A file at a revision, or null if it does not exist there. */
  async showFile(rev: string, file: string): Promise<string | null> {
    assertRepoPath(file);
    const r = await this.run(['show', `${rev}:${file}`]);
    return r.code === 0 ? r.stdout : null;
  }

  /** The revision a change is at: its local branch, else the one of the remote. */
  async changeRef(branch: string): Promise<string> {
    if (await this.localBranchExists(branch)) return `refs/heads/${branch}`;
    if (await this.refExists(`refs/remotes/${this.remote}/${branch}`)) return `refs/remotes/${this.remote}/${branch}`;
    throw new HelperError(`The branch "${branch}" no longer exists: the change cannot be shown`, { status: 404, code: 'branch-gone' });
  }

  /** Where a change left main: what main got later is not part of what differs. */
  async leftMainAt(ref: string): Promise<string> {
    return (await this.git(['merge-base', await this.baseRef(), ref], { message: 'The change has nothing in common with the published version', code: 'no-merge-base', status: 409 })).trim();
  }

  /** Every file that differs between a revision and another one, or the working copy. */
  async differing(from: string, to?: string): Promise<string[]> {
    const known = await this.git(['diff', '--name-only', '--no-renames', '-z', from, ...(to ? [to] : []), '--']);
    const made = to ? '' : await this.git(['ls-files', '--others', '--exclude-standard', '-z']);
    return `${known}\0${made}`.split('\0').filter(Boolean);
  }

  /** The text of the files at a revision whose path is wanted, all in one go: the working copy is not touched. */
  async readFiles(rev: string, wanted: (file: string) => boolean): Promise<Record<string, string>> {
    const found = (await this.git(['ls-tree', '-r', '-z', rev])).split('\0').flatMap((line) => {
      const m = /^100\d{3} blob ([0-9a-f]+)\t([\s\S]+)$/.exec(line);
      return m && wanted(m[2]!) ? [{ oid: m[1]!, file: m[2]! }] : [];
    });
    const out: Record<string, string> = {};
    if (!found.length) return out;
    // One byte is one character here: the sizes git says are in bytes.
    const r = await this.run(['cat-file', '--batch'], `${found.map((f) => f.oid).join('\n')}\n`, 'latin1');
    if (r.code !== 0) throw new HelperError('git cat-file failed', { status: 500, code: 'git', detail: r.stderr.trim() });
    let at = 0;
    for (const { oid, file } of found) {
      const end = r.stdout.indexOf('\n', at);
      const size = Number(r.stdout.slice(at, end).split(' ')[2]);
      if (end < 0 || !Number.isInteger(size)) throw new HelperError(`git could not read ${file}`, { status: 500, code: 'git', detail: oid });
      out[file] = Buffer.from(r.stdout.slice(end + 1, end + 1 + size), 'latin1').toString('utf8');
      at = end + 1 + size + 1;
    }
    return out;
  }

  /** The files below a folder at a revision. */
  async listFiles(rev: string, dir: string): Promise<string[]> {
    const r = await this.run(['ls-tree', '-r', '--name-only', rev, '--', dir]);
    return r.code === 0 ? r.stdout.split('\n').filter(Boolean) : [];
  }
}
