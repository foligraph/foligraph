/** git, run without a shell in the working copy. */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

export async function git(cwd: string, args: string[], maxBuffer = 256 * 1024 * 1024): Promise<string> {
  const { stdout } = await run('git', args, { cwd, maxBuffer });
  return stdout;
}

export async function isGitRepo(cwd: string) {
  try {
    return (await git(cwd, ['rev-parse', '--is-inside-work-tree'])).trim() === 'true';
  } catch {
    return false;
  }
}

export async function currentCommit(cwd: string) {
  return (await git(cwd, ['rev-parse', 'HEAD'])).trim();
}

/** The branch being built: CI's variables first (detached checkouts), then git. */
export async function currentBranch(cwd: string) {
  const env = process.env;
  const fromCi = env.GITHUB_HEAD_REF || env.GITHUB_REF_NAME || env.CI_MERGE_REQUEST_SOURCE_BRANCH_NAME || env.CI_COMMIT_BRANCH;
  if (fromCi) return fromCi;
  return (await git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
}

export interface ChangedFile {
  /** A added, M modified, D deleted, T type changed. */
  status: string;
  path: string;
}

/** The files changed between two commits, or undefined if "from" is not in the history. */
export async function changedFiles(cwd: string, from: string, to: string): Promise<ChangedFile[] | undefined> {
  try {
    await git(cwd, ['cat-file', '-e', `${from}^{commit}`]);
  } catch {
    return undefined;
  }
  const out = await git(cwd, ['diff', '--name-status', '--no-renames', '-z', from, to]);
  const parts = out.split('\0').filter(Boolean);
  const files: ChangedFile[] = [];
  for (let i = 0; i + 1 < parts.length; i += 2) files.push({ status: parts[i]!, path: parts[i + 1]! });
  return files;
}

/** Every file tracked in the commit (for the binary check). */
export async function trackedFiles(cwd: string): Promise<string[]> {
  return (await git(cwd, ['ls-files', '-z'])).split('\0').filter(Boolean);
}

/**
 * The files of the working copy that differ from the checked-out commit (staged, unstaged and
 * untracked, ignored files left out): a Publication is built from a commit only.
 */
export async function uncommittedFiles(cwd: string): Promise<string[]> {
  const out = await git(cwd, ['status', '--porcelain=v1', '-z', '--untracked-files=all']);
  return out
    .split('\0')
    .filter(Boolean)
    .filter((line) => /^.. /.test(line))
    .map((line) => line.slice(3));
}

/** The commit a revision names, or undefined if the repository does not have it. */
export async function resolveCommit(cwd: string, rev: string): Promise<string | undefined> {
  try {
    return (await git(cwd, ['rev-parse', '--verify', '--quiet', `${rev}^{commit}`])).trim();
  } catch {
    return undefined;
  }
}
