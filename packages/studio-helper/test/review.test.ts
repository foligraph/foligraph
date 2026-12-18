import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { HostingClient, Workspace, type FetchLike } from '../src/index.js';
import { git, makeRepo } from './helpers.js';

/** A minimal in-memory GitHub: pull requests by number. */
function fakeGitHub() {
  const prs = new Map<number, { number: number; state: 'open' | 'closed'; merged: boolean; head: string; title: string }>();
  const calls: string[] = [];
  const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
  const view = (p: { number: number; state: string; merged: boolean; head: string; title: string }) => ({
    number: p.number,
    html_url: `https://github.com/acme/acme-content/pull/${p.number}`,
    title: p.title,
    state: p.state,
    merged: p.merged,
    merged_at: p.merged ? '2026-12-10T00:00:00Z' : null,
    mergeable: true,
    mergeable_state: 'clean',
    head: { ref: p.head, sha: 'sha' },
    requested_reviewers: [],
  });
  const fetch: FetchLike = async (url, init) => {
    const method = init?.method ?? 'GET';
    const path = new URL(url).pathname.replace('/repos/acme/acme-content', '');
    const query = new URL(url).searchParams;
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    calls.push(`${method} ${path}`);
    let m: RegExpExecArray | null;
    if (method === 'POST' && path === '/pulls') {
      const n = prs.size + 1;
      prs.set(n, { number: n, state: 'open', merged: false, head: body.head, title: body.title });
      return json({ number: n }, 201);
    }
    if (method === 'GET' && path === '/pulls') {
      const head = query.get('head')?.split(':')[1];
      return json([...prs.values()].filter((p) => !head || p.head === head).map(view));
    }
    if ((m = /^\/pulls\/(\d+)$/.exec(path))) {
      const p = prs.get(Number(m[1]))!;
      if (method === 'PATCH') p.state = body.state;
      return json(view(p));
    }
    if ((m = /^\/pulls\/(\d+)\/merge$/.exec(path))) {
      const p = prs.get(Number(m[1]))!;
      p.state = 'closed';
      p.merged = true;
      return json({ merged: true });
    }
    if (/\/(reviews|comments)$/.test(path)) return json([]);
    if (/check-runs$/.test(path)) return json({ check_runs: [] });
    if (/status$/.test(path)) return json({ statuses: [] });
    if (method === 'DELETE') return new Response(null, { status: 204 });
    return json({ message: 'Not Found' }, 404);
  };
  return { fetch, prs, calls };
}

describe('Review requests of changes', () => {
  let cleanup: (() => void) | undefined;
  afterEach(() => cleanup?.());

  it('submits, discards (and refuses to reopen), reopens a closed one and merges', async () => {
    const repo = makeRepo();
    cleanup = repo.cleanup;
    const gh = fakeGitHub();
    const hosting = new HostingClient({ kind: 'github', owner: 'acme', repo: 'acme-content', host: 'github.com' }, { fetch: gh.fetch, token: 'gho_x' });
    const ws = await Workspace.open({ root: repo.work, hosting, credentialsCheck: async () => false });

    // Agent / editor: start, edit, commit, submit.
    await ws.startChange('spring-campaign');
    const meta = join(repo.work, 'content/home/meta.json');
    writeFileSync(meta, readFileSync(meta, 'utf8').replace('"Acme"', '"Acme Spring"'));
    await ws.commit({ message: 'Spring title', push: false });
    const rr = await ws.submit('spring-campaign', { title: 'Spring campaign' });
    expect(rr).toMatchObject({ number: 1, state: 'open', mergeable: 'clean' });
    expect(git(repo.origin, 'branch', '--list', 'change/spring-campaign').trim()).toBe('change/spring-campaign');
    // Submitting again returns the open one.
    expect((await ws.submit('spring-campaign', { title: 'Again' })).number).toBe(1);
    expect((await ws.listChanges()).map((c) => [c.name, c.state, c.reviewRequest?.number])).toEqual([['spring-campaign', 'in-review', 1]]);

    // Discard: the RR is closed, the branch deleted; it cannot be reopened.
    await ws.discard('spring-campaign');
    expect(gh.prs.get(1)!.state).toBe('closed');
    expect(git(repo.origin, 'branch', '--list', 'change/spring-campaign').trim()).toBe('');
    expect(await ws.git.currentBranch()).toBe('main');
    await expect(ws.reopen('spring-campaign')).rejects.toMatchObject({ code: 'branch-gone' });

    // A review request closed in the hosting while the branch exists can be reopened.
    await ws.startChange('typo-fix');
    writeFileSync(meta, readFileSync(meta, 'utf8').replace('"Acme"', '"ACME"'));
    await ws.commit({ message: 'Fix the name' });
    const fix = await ws.submit('typo-fix', { title: 'Typo fix' });
    gh.prs.get(fix.number)!.state = 'closed';
    expect((await ws.review('typo-fix'))!.state).toBe('closed');
    expect((await ws.reopen('typo-fix')).state).toBe('open');

    // Merge: merged in the hosting, the branch deleted there and here.
    const merged = await ws.merge('typo-fix');
    expect(merged.state).toBe('merged');
    expect(gh.calls).toContain('DELETE /git/refs/heads/change/typo-fix');
    expect(git(repo.work, 'branch', '--list', 'change/typo-fix').trim()).toBe('');
    expect(await ws.git.currentBranch()).toBe('main');
    await expect(ws.discard('typo-fix')).rejects.toMatchObject({ code: 'merged' });
  });
});
