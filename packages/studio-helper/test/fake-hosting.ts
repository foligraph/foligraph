/** GitHub's and GitLab's API over a bare git repository (real commits, trees and merges), for the tests of BrowserGit. */
import { execFileSync } from 'node:child_process';
import * as nodeFs from 'node:fs';
import { join } from 'node:path';
import type { FetchLike } from '../src/hosting-api.js';

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** git in the bare "origin", with an input and an index of its own. */
function bare(origin: string) {
  const run = (args: string[], input?: string | Buffer, env: Record<string, string> = {}) =>
    execFileSync('git', args, {
      cwd: origin,
      input,
      env: { ...process.env, GIT_AUTHOR_NAME: 'Ada', GIT_AUTHOR_EMAIL: 'ada@example.com', GIT_COMMITTER_NAME: 'Ada', GIT_COMMITTER_EMAIL: 'ada@example.com', ...env },
      stdio: ['pipe', 'pipe', 'pipe'],
    }).toString();
  const tryRun = (args: string[]) => {
    try {
      return run(args).trim();
    } catch {
      return null;
    }
  };
  let n = 0;
  return {
    run,
    sha: (ref: string) => tryRun(['rev-parse', '--verify', '-q', `${ref}^{commit}`]),
    heads: () =>
      run(['for-each-ref', '--format=%(refname:short) %(objectname)', 'refs/heads/'])
        .split('\n')
        .filter(Boolean)
        .map((l) => l.split(' ') as [string, string]),
    tree: (rev: string) =>
      run(['ls-tree', '-r', rev])
        .split('\n')
        .filter(Boolean)
        .map((l) => {
          const [meta, path] = l.split('\t');
          return { path: path!, sha: meta!.split(' ')[2]! };
        }),
    blob: (sha: string) => execFileSync('git', ['cat-file', 'blob', sha], { cwd: origin }),
    hash: (content: Buffer) => run(['hash-object', '-w', '--stdin'], content).trim(),
    /** A tree from a commit's (or tree's) with some files written or removed. */
    writeTree(from: string, files: { path: string; sha: string | null }[]) {
      const index = join(origin, `index-${process.pid}-${n++}`);
      const env = { GIT_INDEX_FILE: index };
      run(['read-tree', from], undefined, env);
      for (const f of files) {
        if (f.sha) run(['update-index', '--add', '--cacheinfo', `100644,${f.sha},${f.path}`], undefined, env);
        else run(['update-index', '--force-remove', f.path], undefined, env);
      }
      const tree = run(['write-tree'], undefined, env).trim();
      nodeFs.rmSync(index, { force: true });
      return tree;
    },
    commitTree: (tree: string, parents: string[], message: string) => run(['commit-tree', tree, ...parents.flatMap((p) => ['-p', p]), '-m', message]).trim(),
    isAncestor: (a: string, b: string) => tryRun(['merge-base', '--is-ancestor', a, b]) !== null,
  };
}

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });

export interface Rr {
  number: number;
  state: 'open' | 'closed';
  merged: boolean;
  head: string;
  title: string;
}

/** GitHub's REST and GraphQL API over the bare repository. */
export function fakeGitHub(origin: string, rrs: Map<number, Rr>, mergeInOrigin: (branch: string) => void): FetchLike {
  const g = bare(origin);
  const view = (p: Rr) => ({
    number: p.number,
    html_url: `https://github.com/acme/content/pull/${p.number}`,
    title: p.title,
    state: p.state,
    merged: p.merged,
    merged_at: p.merged ? '2026-12-18T00:00:00Z' : null,
    mergeable: true,
    mergeable_state: 'clean',
    head: { ref: p.head, sha: 'sha' },
    requested_reviewers: [],
  });
  return async (url, init) => {
    const method = init?.method ?? 'GET';
    const u = new URL(url);
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    if (u.pathname === '/graphql') {
      const oids = [...String(body.query).matchAll(/(b\d+): object\(oid: "([0-9a-f]+)"\)/g)];
      return json({ data: { repository: Object.fromEntries(oids.map(([, k, sha]) => [k, { text: g.blob(sha!).toString('utf8'), isBinary: false }])) } });
    }
    const path = decodeURIComponent(u.pathname.replace('/repos/acme/content', ''));
    let m: RegExpExecArray | null;
    if (path === '' && method === 'GET') return json({ default_branch: 'main' });
    if ((m = /^\/git\/matching-refs\/heads\/(.*)$/.exec(path))) {
      const prefix = m[1]!;
      return json(g.heads().filter(([n]) => n.startsWith(prefix)).map(([n, sha]) => ({ ref: `refs/heads/${n}`, object: { sha } })));
    }
    if ((m = /^\/git\/ref\/heads\/(.+)$/.exec(path))) {
      const sha = g.sha(`refs/heads/${m[1]}`);
      return sha ? json({ ref: `refs/heads/${m[1]}`, object: { sha } }) : json({ message: 'Not Found' }, 404);
    }
    if ((m = /^\/git\/commits\/([0-9a-f]+)$/.exec(path))) {
      const [tree, ...parents] = g.run(['log', '-1', '--format=%T %P', m[1]!]).trim().split(' ').filter(Boolean);
      return json({ sha: m[1], tree: { sha: tree }, parents: parents.map((sha) => ({ sha })) });
    }
    if ((m = /^\/git\/trees\/([0-9a-f]+)$/.exec(path)) && method === 'GET') {
      return json({ sha: m[1], truncated: false, tree: g.tree(m[1]!).map((e) => ({ path: e.path, type: 'blob', sha: e.sha, mode: '100644' })) });
    }
    if ((m = /^\/git\/blobs\/([0-9a-f]+)$/.exec(path))) return json({ sha: m[1], content: g.blob(m[1]!).toString('base64'), encoding: 'base64' });
    if (path === '/git/blobs' && method === 'POST') return json({ sha: g.hash(Buffer.from(body.content, 'base64')) }, 201);
    if (path === '/git/trees' && method === 'POST') {
      const files = (body.tree as Json[]).map((e) => ({ path: e.path as string, sha: e.content !== undefined ? g.hash(Buffer.from(e.content, 'utf8')) : (e.sha as string | null) }));
      return json({ sha: g.writeTree(body.base_tree, files) }, 201);
    }
    if (path === '/git/commits' && method === 'POST') return json({ sha: g.commitTree(body.tree, body.parents, body.message) }, 201);
    if (path === '/git/refs' && method === 'POST') {
      if (g.sha(body.ref)) return json({ message: 'Reference already exists' }, 422);
      g.run(['update-ref', body.ref, body.sha]);
      return json({ ref: body.ref, object: { sha: body.sha } }, 201);
    }
    if ((m = /^\/git\/refs\/heads\/(.+)$/.exec(path))) {
      const ref = `refs/heads/${m[1]}`;
      if (method === 'DELETE') {
        if (g.sha(ref)) g.run(['update-ref', '-d', ref]);
        return new Response(null, { status: 204 });
      }
      const old = g.sha(ref)!;
      if (!body.force && !g.isAncestor(old, body.sha)) return json({ message: 'Update is not a fast forward' }, 422);
      g.run(['update-ref', ref, body.sha]);
      return json({ ref, object: { sha: body.sha } });
    }
    if ((m = /^\/compare\/([0-9a-f]+)\.\.\.([0-9a-f]+)$/.exec(path))) {
      const mb = g.run(['merge-base', m[1]!, m[2]!]).trim();
      return json({ merge_base_commit: { sha: mb }, ahead_by: Number(g.run(['rev-list', '--count', `${m[1]}..${m[2]}`]).trim()) });
    }
    if (method === 'POST' && path === '/pulls') {
      const n = rrs.size + 1;
      rrs.set(n, { number: n, state: 'open', merged: false, head: body.head, title: body.title });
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
      mergeInOrigin(p.head);
      p.state = 'closed';
      p.merged = true;
      return json({ merged: true });
    }
    if (/\/(reviews|comments)$/.test(path)) return json([]);
    if (/check-runs$/.test(path)) return json({ check_runs: [] });
    if (/status$/.test(path)) return json({ statuses: [] });
    return json({ message: `Not Found: ${method} ${path}` }, 404);
  };
}

/** GitLab's REST API over the bare repository. */
export function fakeGitLab(origin: string, rrs: Map<number, Rr>, mergeInOrigin: (branch: string) => void): FetchLike {
  const g = bare(origin);
  const view = (p: Rr) => ({
    iid: p.number,
    web_url: `https://gitlab.com/acme/content/-/merge_requests/${p.number}`,
    title: p.title,
    state: p.merged ? 'merged' : p.state === 'open' ? 'opened' : 'closed',
    source_branch: p.head,
    sha: 'sha',
    reviewers: [],
    detailed_merge_status: 'mergeable',
  });
  return async (url, init) => {
    const method = init?.method ?? 'GET';
    const u = new URL(url);
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    const path = decodeURIComponent(u.pathname.replace('/projects/acme%2Fcontent', ''));
    const q = u.searchParams;
    let m: RegExpExecArray | null;
    if (path === '' && method === 'GET') return json({ default_branch: 'main' });
    if (path === '/repository/branches' && method === 'GET') {
      const search = (q.get('search') ?? '').replace(/^\^/, '');
      return json(g.heads().filter(([n]) => n.startsWith(search)).map(([name, id]) => ({ name, commit: { id } })));
    }
    if (path === '/repository/branches' && method === 'POST') {
      g.run(['update-ref', `refs/heads/${q.get('branch')}`, q.get('ref')!]);
      return json({ name: q.get('branch') }, 201);
    }
    if ((m = /^\/repository\/branches\/(.+)$/.exec(path))) {
      const ref = `refs/heads/${m[1]}`;
      const sha = g.sha(ref);
      if (method === 'DELETE') {
        if (sha) g.run(['update-ref', '-d', ref]);
        return new Response(null, { status: 204 });
      }
      return sha ? json({ name: m[1], commit: { id: sha } }) : json({ message: '404 Branch Not Found' }, 404);
    }
    if (path === '/repository/tree') {
      const all = g.tree(q.get('ref')!).map((e) => ({ id: e.sha, path: e.path, type: 'blob' }));
      const per = Number(q.get('per_page'));
      const page = Number(q.get('page'));
      return json(all.slice((page - 1) * per, page * per));
    }
    if ((m = /^\/repository\/blobs\/([0-9a-f]+)$/.exec(path))) return json({ sha: m[1], content: g.blob(m[1]!).toString('base64'), encoding: 'base64' });
    if (path === '/repository/merge_base') {
      const [a, b] = q.getAll('refs[]');
      return json({ id: g.run(['merge-base', a!, b!]).trim() });
    }
    if (path === '/repository/compare') {
      const n = Number(g.run(['rev-list', '--count', `${q.get('from')}..${q.get('to')}`]).trim());
      return json({ commits: Array.from({ length: n }, () => ({})) });
    }
    if (path === '/repository/commits' && method === 'POST') {
      const ref = `refs/heads/${body.branch}`;
      const tip = g.sha(ref);
      const parent = tip && !body.force ? tip : body.start_sha;
      const have = new Set(g.tree(parent).map((e) => e.path));
      const files: { path: string; sha: string | null }[] = [];
      for (const a of body.actions as Json[]) {
        if (a.action === 'create' && have.has(a.file_path)) return json({ message: `A file with this name already exists: ${a.file_path}` }, 400);
        if ((a.action === 'update' || a.action === 'delete') && !have.has(a.file_path)) return json({ message: `A file with this name doesn't exist: ${a.file_path}` }, 400);
        files.push({ path: a.file_path, sha: a.action === 'delete' ? null : g.hash(Buffer.from(a.content, a.encoding === 'base64' ? 'base64' : 'utf8')) });
      }
      const sha = g.commitTree(g.writeTree(parent, files), [parent], body.commit_message);
      g.run(['update-ref', ref, sha]);
      return json({ id: sha }, 201);
    }
    if (method === 'POST' && path === '/merge_requests') {
      const n = rrs.size + 1;
      rrs.set(n, { number: n, state: 'open', merged: false, head: body.source_branch, title: body.title });
      return json({ iid: n }, 201);
    }
    if (method === 'GET' && path === '/merge_requests') {
      const head = q.get('source_branch');
      return json([...rrs.values()].filter((p) => !head || p.head === head).map(view));
    }
    if ((m = /^\/merge_requests\/(\d+)$/.exec(path))) {
      const p = rrs.get(Number(m[1]))!;
      if (method === 'PUT') p.state = body.state_event === 'close' ? 'closed' : 'open';
      return json(view(p));
    }
    if ((m = /^\/merge_requests\/(\d+)\/merge$/.exec(path))) {
      const p = rrs.get(Number(m[1]))!;
      mergeInOrigin(p.head);
      p.state = 'closed';
      p.merged = true;
      return json(view(p));
    }
    if (/\/notes$/.test(path)) return json([]);
    return json({ message: `404 Not Found: ${method} ${path}` }, 404);
  };
}

