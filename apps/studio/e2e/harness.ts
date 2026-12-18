/**
 * End-to-end harness: a content repository in a temporary folder (a bare "origin" and a working copy with
 * one of the fixtures committed on main), the real Studio helper on it serving the Studio's static build
 * (apps/studio/out), and an in-memory GitHub whose review requests merge in that origin.
 */
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HostingClient, startHelper, type FetchLike, type HelperHandle } from '@foligraph/studio-helper';

const here = dirname(fileURLToPath(import.meta.url));
export const STUDIO_OUT = resolve(here, '../out');
export const FIXTURES = resolve(here, '../../../fixtures');

export function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

const configure = (dir: string) => {
  git(dir, 'config', 'user.name', 'Test Editor');
  git(dir, 'config', 'user.email', 'editor@example.com');
  git(dir, 'config', 'commit.gpgsign', 'false');
  git(dir, 'config', 'core.hooksPath', '/dev/null');
};

/** A review request as the fake GitHub keeps it; reviews, comments and checks are set by a test. */
export interface FakeRr {
  number: number;
  state: 'open' | 'closed';
  merged: boolean;
  head: string;
  title: string;
  reviews: { user: { login: string }; state: string; submitted_at: string }[];
  comments: { user: { login: string }; body: string; created_at: string; path?: string }[];
  checks: { name: string; status: string; conclusion: string | null; output?: { summary?: string; text?: string } }[];
  requiredReviewers: string[];
}

export interface Repo {
  dir: string;
  origin: string;
  work: string;
  helper: HelperHandle;
  url: string;
  rrs: Map<number, FakeRr>;
  /** The file at a ref of the origin, or null. */
  show(ref: string, path: string): string | null;
  /** Commit subjects of a branch of the origin, newest first; [] when it does not exist. */
  log(branch: string): string[];
  branches(): string[];
  close(): Promise<void>;
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

/** GitHub's pull requests over the bare origin: merging one merges its branch into main there. */
function fakeGitHub(origin: string, rrs: Map<number, FakeRr>): FetchLike {
  const view = (p: FakeRr) => {
    const approved = new Set(p.reviews.filter((r) => r.state === 'APPROVED').map((r) => r.user.login));
    const missing = p.requiredReviewers.filter((r) => !approved.has(r));
    return {
      number: p.number,
      html_url: `https://github.com/acme/content/pull/${p.number}`,
      title: p.title,
      state: p.state,
      merged: p.merged,
      merged_at: p.merged ? '2026-12-18T00:00:00Z' : null,
      mergeable: true,
      mergeable_state: missing.length || p.checks.some((c) => c.conclusion === 'failure') ? 'blocked' : 'clean',
      head: { ref: p.head, sha: 'sha' },
      requested_reviewers: missing.map((login) => ({ login })),
    };
  };
  return async (url, init) => {
    const method = init?.method ?? 'GET';
    const u = new URL(url);
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const path = decodeURIComponent(u.pathname.replace('/repos/acme/content', ''));
    let m: RegExpExecArray | null;
    if (method === 'POST' && path === '/pulls') {
      const n = rrs.size + 1;
      rrs.set(n, { number: n, state: 'open', merged: false, head: body.head, title: body.title, reviews: [], comments: [], checks: [], requiredReviewers: [] });
      return json({ number: n }, 201);
    }
    if (method === 'GET' && path === '/pulls') {
      const head = u.searchParams.get('head')?.split(':')[1];
      return json([...rrs.values()].filter((p) => !head || p.head === head).map(view));
    }
    if ((m = /^\/pulls\/(\d+)$/.exec(path))) {
      const p = rrs.get(Number(m[1]))!;
      if (method === 'PATCH') p.state = body.state;
      return json(view(p));
    }
    if ((m = /^\/pulls\/(\d+)\/merge$/.exec(path))) {
      const p = rrs.get(Number(m[1]))!;
      if (view(p).mergeable_state !== 'clean') return json({ message: 'At least 1 approving review is required by reviewers with write access.' }, 405);
      const tmp = mkdtempSync(join(tmpdir(), 'foligraph-merge-'));
      try {
        execFileSync('git', ['clone', '-q', '-b', 'main', origin, tmp], { stdio: 'ignore' });
        configure(tmp);
        git(tmp, 'merge', '--no-ff', '-q', '-m', `Merge pull request #${p.number}`, `origin/${p.head}`);
        git(tmp, 'push', '-q', 'origin', 'main');
      } finally {
        rmSync(tmp, { recursive: true, force: true });
      }
      p.state = 'closed';
      p.merged = true;
      return json({ merged: true });
    }
    if ((m = /^\/pulls\/(\d+)\/reviews$/.exec(path))) return json(rrs.get(Number(m[1]))!.reviews);
    if ((m = /^\/(?:pulls|issues)\/(\d+)\/comments$/.exec(path))) return json(path.startsWith('/pulls') ? rrs.get(Number(m[1]))!.comments.filter((c) => c.path) : rrs.get(Number(m[1]))!.comments.filter((c) => !c.path));
    if (/check-runs$/.test(path)) {
      const p = [...rrs.values()].find((x) => path.includes(x.head)) ?? [...rrs.values()].at(-1);
      return json({ check_runs: p?.checks ?? [] });
    }
    if (/status$/.test(path)) return json({ statuses: [] });
    if (method === 'DELETE' && (m = /^\/git\/refs\/heads\/(.+)$/.exec(path))) {
      try {
        git(origin, 'update-ref', '-d', `refs/heads/${m[1]}`);
      } catch {
        return json({ message: 'Reference does not exist' }, 422);
      }
      return new Response(null, { status: 204 });
    }
    return json({ message: `Not Found: ${method} ${path}` }, 404);
  };
}

export interface RepoOptions {
  /** Called with the working copy after the fixture is copied, before the first commit. */
  prepare?: (work: string) => void;
  /** Branches made in the origin before the Studio opens: name → edits as path → text. */
  branches?: Record<string, Record<string, string>>;
  /** The branch the working copy has checked out when the Studio opens (default main). */
  checkout?: string;
}

/** A fixture as a content repository with the Studio helper on it. */
export async function openRepo(fixture: 'acme-content' | 'casino', options: RepoOptions = {}): Promise<Repo> {
  const dir = mkdtempSync(join(tmpdir(), 'foligraph-e2e-'));
  const origin = join(dir, 'origin.git');
  const work = join(dir, 'work');
  execFileSync('git', ['init', '-q', '--bare', origin]);
  git(origin, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  execFileSync('git', ['clone', '-q', origin, work], { stdio: 'ignore' });
  configure(work);
  git(work, 'checkout', '-q', '-b', 'main');
  cpSync(join(FIXTURES, fixture), work, { recursive: true });
  options.prepare?.(work);
  git(work, 'add', '-A');
  git(work, 'commit', '-q', '-m', 'Initial content');
  git(work, 'push', '-q', '-u', 'origin', 'main');
  for (const [name, files] of Object.entries(options.branches ?? {})) {
    git(work, 'checkout', '-q', '-b', name, 'main');
    for (const [p, text] of Object.entries(files)) writeFileSync(join(work, p), text);
    git(work, 'commit', '-q', '-am', `Edit on ${name}`);
    git(work, 'push', '-q', 'origin', name);
    git(work, 'checkout', '-q', 'main');
  }
  if (options.checkout) git(work, 'checkout', '-q', options.checkout);
  const rrs = new Map<number, FakeRr>();
  const hosting = new HostingClient({ kind: 'github', owner: 'acme', repo: 'content', host: 'github.com' }, { fetch: fakeGitHub(origin, rrs), token: 'gho_e2e' });
  const helper = await startHelper({ root: work, studioDir: STUDIO_OUT, hosting, credentialsCheck: async () => false });
  const tryGit = (...a: string[]) => {
    try {
      return git(origin, ...a);
    } catch {
      return null;
    }
  };
  return {
    dir,
    origin,
    work,
    helper,
    url: helper.url,
    rrs,
    show: (ref, p) => tryGit('show', `${ref}:${p}`),
    log: (branch) => (tryGit('log', '--format=%s', branch) ?? '').split('\n').filter(Boolean),
    branches: () => git(origin, 'for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n').filter(Boolean),
    close: async () => {
      await helper.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** A field of an entry's meta.json at a ref of the origin. */
export function fieldAt(repo: Repo, ref: string, entry: string, field: string): unknown {
  const text = repo.show(ref, `content/${entry}/meta.json`);
  return text ? (JSON.parse(text) as { fields: Record<string, unknown> }).fields[field] : undefined;
}

export const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8')) as Record<string, unknown>;
