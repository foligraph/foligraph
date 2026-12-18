/**
 * ADR "Outside outages fail fast": calls to the git hosting have a timeout, a transient failure is
 * retried a few times with backoff and jitter when repeating the call is safe, a call that changes
 * something is not repeated blindly, and while the hosting is down an action is refused as temporary
 * with nothing half done.
 */
import * as nodeFs from 'node:fs';
import { request as httpRequest } from 'node:http';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserGit } from '../src/browser-git.js';
import { HostingClient, startHelper, type HelperHandle } from '../src/index.js';
import { HOSTING_RETRY, HostingApi, type FetchLike, type RetryPolicy } from '../src/hosting-api.js';
import { GitHubRepo } from '../src/remote-repo.js';
import { fakeGitHub, type Rr } from './fake-hosting.js';
import { git, makeRepo } from './helpers.js';

const INFO = { kind: 'github' as const, owner: 'acme', repo: 'acme-content', host: 'github.com' };
const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', ...headers } });

/** A hosting that answers each call with the next of `answers` (the last one repeats), counting calls. */
function scripted(answers: Array<() => Response | Promise<Response>>) {
  const calls: { method: string; url: string; at: number }[] = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ method: init?.method ?? 'GET', url, at: Date.now() });
    return answers[Math.min(calls.length - 1, answers.length - 1)]!();
  };
  return { fetch, calls };
}

/** Production settings, but the waits are recorded instead of slept. */
function recordingWaits(): { policy: RetryPolicy; waits: number[] } {
  const waits: number[] = [];
  return { waits, policy: { sleep: async (ms) => void waits.push(ms) } };
}

/** A fetch that never answers until its signal aborts it. */
const hanging: FetchLike = (_url, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('This operation was aborted'), { name: 'AbortError' })));
  });

describe('calls to the git hosting', () => {
  afterEach(() => vi.useRealTimers());

  it('retries a 503 and succeeds on the first retry', async () => {
    const hosting = scripted([() => json({ message: 'busy' }, 503), () => json({ default_branch: 'main' })]);
    const { policy, waits } = recordingWaits();
    const api = new HostingApi(INFO, { fetch: hosting.fetch, token: 't', retry: policy });
    await expect(api.request('GET', '/repos/acme/acme-content')).resolves.toEqual({ default_branch: 'main' });
    expect(hosting.calls).toHaveLength(2);
    expect(waits).toHaveLength(1);
  });

  it('gives up after 3 retries against a hosting that always answers 503, waiting a random part of a doubling backoff', async () => {
    const run = async () => {
      const hosting = scripted([() => json({ message: 'unavailable' }, 503)]);
      const { policy, waits } = recordingWaits();
      const api = new HostingApi(INFO, { fetch: hosting.fetch, token: 't', retry: policy });
      const err = await api.request('GET', '/repos/acme/acme-content').catch((e: unknown) => e);
      expect(err).toMatchObject({ status: 503, code: 'hosting-unavailable', message: 'GitHub is not answering: try again in a moment' });
      expect(hosting.calls).toHaveLength(HOSTING_RETRY.retries + 1);
      waits.forEach((w, i) => {
        expect(w).toBeGreaterThanOrEqual(0);
        expect(w).toBeLessThan(250 * 2 ** i); // the first backoff of 250 ms, doubled at each retry
      });
      return waits;
    };
    const first = await run();
    const second = await run();
    expect(first).toHaveLength(3);
    expect(second).not.toEqual(first); // jitter: two runs never wait the same
  });

  it('does not retry a 400: the hosting refused the call itself', async () => {
    const hosting = scripted([() => json({ message: 'Problems parsing JSON' }, 400)]);
    const api = new HostingApi(INFO, { fetch: hosting.fetch, token: 't', retry: recordingWaits().policy });
    await expect(api.request('GET', '/repos/acme/acme-content')).rejects.toMatchObject({ code: 'hosting-refused', detail: 'Problems parsing JSON' });
    expect(hosting.calls).toHaveLength(1);
  });

  it('waits at least as long as a 429 asks with Retry-After', async () => {
    const hosting = scripted([() => json({ message: 'slow down' }, 429, { 'retry-after': '2' }), () => json({ ok: 1 })]);
    const { policy, waits } = recordingWaits();
    const api = new HostingApi(INFO, { fetch: hosting.fetch, token: 't', retry: policy });
    await expect(api.request('GET', '/repos/acme/acme-content')).resolves.toEqual({ ok: 1 });
    expect(waits).toEqual([2000]);
  });

  it('refuses at once when Retry-After asks for longer than the deadline leaves, and passes it on', async () => {
    const hosting = scripted([() => json({ message: 'rate limit' }, 429, { 'retry-after': '120' })]);
    const { policy, waits } = recordingWaits();
    const api = new HostingApi(INFO, { fetch: hosting.fetch, token: 't', retry: policy });
    await expect(api.request('GET', '/repos/acme/acme-content')).rejects.toMatchObject({ status: 503, code: 'hosting-unavailable', retryAfter: 120 });
    expect(hosting.calls).toHaveLength(1);
    expect(waits).toEqual([]);
  });

  it('cuts an attempt off at its timeout of 10 s and ends the whole call within its deadline of 30 s', async () => {
    vi.useFakeTimers();
    const starts: number[] = [];
    const ends: number[] = [];
    const fetch: FetchLike = (url, init) => {
      starts.push(Date.now());
      init?.signal?.addEventListener('abort', () => ends.push(Date.now()));
      return hanging(url, init);
    };
    const t0 = Date.now();
    const api = new HostingApi(INFO, { fetch, token: 't' }); // production settings
    const outcome = api.request('GET', '/repos/acme/acme-content').catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(HOSTING_RETRY.deadline + 1000);
    const err = await outcome;
    expect(err).toMatchObject({ status: 503, code: 'hosting-unavailable' });
    expect((err as { detail: string }).detail).toMatch(/no answer within \d+ ms/);
    expect(ends[0]! - starts[0]!).toBe(HOSTING_RETRY.timeout);
    expect(starts.length).toBeGreaterThan(1); // a timeout is transient: the GET was retried
    for (let i = 0; i < ends.length; i++) expect(ends[i]! - starts[i]!).toBeLessThanOrEqual(HOSTING_RETRY.timeout);
    expect(Math.max(...ends) - t0).toBeLessThanOrEqual(HOSTING_RETRY.deadline);
  });

  it('does not open a pull request twice when the answer to opening it is lost', async () => {
    const prs: { number: number; head: { ref: string }; state: string }[] = [];
    let posts = 0;
    const fetch: FetchLike = async (url, init) => {
      const method = init?.method ?? 'GET';
      const path = new URL(url).pathname;
      if (method === 'POST' && path.endsWith('/pulls')) {
        posts++;
        prs.push({ number: prs.length + 1, head: { ref: JSON.parse(String(init!.body)).head }, state: 'open' });
        return json({ message: 'Bad gateway' }, 502); // opened, but the answer is lost
      }
      if (method === 'GET' && path.endsWith('/pulls')) return json(prs.map((p) => ({ ...p, html_url: `https://github.com/acme/acme-content/pull/${p.number}`, title: 'Spring' })));
      if (/\/pulls\/\d+$/.test(path)) return json({ ...prs[0], html_url: 'https://github.com/acme/acme-content/pull/1', title: 'Spring', mergeable_state: 'clean' });
      if (/check-runs$/.test(path)) return json({ check_runs: [] });
      if (/status$/.test(path)) return json({ statuses: [] });
      return json([]);
    };
    const api = new HostingApi(INFO, { fetch, token: 't', retry: recordingWaits().policy });
    const rr = await api.openReviewRequest({ branch: 'change/spring', base: 'main', title: 'Spring' });
    expect(rr).toMatchObject({ number: 1, state: 'open' });
    expect(posts).toBe(1);
    expect(prs).toHaveLength(1);
  });

  describe('against a git hosting', () => {
    let repo: ReturnType<typeof makeRepo> | undefined;
    afterEach(() => repo?.cleanup());

    it('moves a branch once when the answer to moving it is lost: the ref update is repeated, the commit is not made twice', async () => {
      repo = makeRepo();
      const origin = fakeGitHub(repo.origin, new Map<number, Rr>(), () => {});
      const seen: string[] = [];
      let lost = false;
      const fetch: FetchLike = async (url, init) => {
        const method = init?.method ?? 'GET';
        const path = new URL(url).pathname;
        seen.push(`${method} ${path}`);
        const res = await origin(url, init);
        if (method === 'PATCH' && path.includes('/git/refs/heads/') && !lost) {
          lost = true;
          return json({ message: 'Bad gateway' }, 502);
        }
        return res;
      };
      const api = new HostingApi({ ...INFO, repo: 'content' }, { fetch, token: 't', apiBase: 'http://api.test', retry: recordingWaits().policy });
      const gh = new GitHubRepo(api, 'http://api.test/graphql');
      const main = git(repo.origin, 'rev-parse', 'main').trim();
      await gh.createBranch('change/spring', main);
      const sha = await gh.commit({
        branch: 'change/spring',
        message: 'Spring',
        parents: [main],
        changes: new Map([['content/home/spring.md', 'Spring\n']]),
        exists: () => false,
      });
      expect(git(repo.origin, 'rev-parse', 'change/spring').trim()).toBe(sha);
      expect(git(repo.origin, 'rev-list', '--count', `${main}..change/spring`).trim()).toBe('1');
      expect(seen.filter((s) => s.startsWith('PATCH'))).toHaveLength(2);
      expect(seen.filter((s) => s.endsWith('/git/commits') && s.startsWith('POST'))).toHaveLength(1);
    });

    it('refuses a commit while the git hosting is down, changes nothing there and keeps the edits', async () => {
      repo = makeRepo();
      const origin = fakeGitHub(repo.origin, new Map<number, Rr>(), () => {});
      let down = false;
      const fetch: FetchLike = (url, init) => (down ? Promise.reject(new TypeError('fetch failed')) : origin(url, init));
      const bg = await BrowserGit.open({
        fs: nodeFs,
        dir: join(repo.dir, 'browser', 'acme'),
        url: 'https://github.com/acme/content',
        token: 'secret-token',
        apiBase: 'http://api.test',
        graphql: 'http://api.test/graphql',
        fetch,
      });
      await bg.startChange('spring');
      const tip = git(repo.origin, 'rev-parse', 'change/spring').trim();
      await bg.files.writeText('content/home/meta.json', JSON.stringify({ type: 'Page', fields: { title: 'Acme in spring' } }, null, 2) + '\n');

      down = true;
      const started = Date.now();
      const err = await bg.commit({ message: 'Spring title' }).catch((e: unknown) => e);
      expect(err).toMatchObject({ status: 503, code: 'hosting-unavailable', message: 'GitHub is not answering: try again in a moment' });
      expect(Date.now() - started).toBeLessThan(HOSTING_RETRY.deadline);
      expect(git(repo.origin, 'rev-parse', 'change/spring').trim()).toBe(tip);
      expect((await bg.session()).dirty).toBe(true);
      expect(await bg.files.readText('content/home/meta.json')).toContain('Acme in spring');

      down = false;
      const r = await bg.commit({ message: 'Spring title' });
      expect(git(repo.origin, 'rev-parse', 'change/spring').trim()).toBe(r.commit);
    }, 30_000);
  });
});

describe('the helper while the git hosting is down', () => {
  let helper: HelperHandle | undefined;
  let repo: ReturnType<typeof makeRepo> | undefined;
  afterEach(async () => {
    await helper?.close();
    repo?.cleanup();
  });

  it('answers 503 with Retry-After and the code "hosting-unavailable"', async () => {
    repo = makeRepo();
    const hosting = new HostingClient(INFO, { fetch: () => Promise.reject(new TypeError('fetch failed')), token: 't', retry: { sleep: async () => {} } });
    helper = await startHelper({ root: repo.work, hosting, credentialsCheck: async () => false });
    const port = helper.port;
    const reply = await new Promise<{ status: number; headers: Record<string, unknown>; body: string }>((resolve, reject) => {
      const req = httpRequest(
        { host: '127.0.0.1', port, path: '/api/changes/spring/review', headers: { host: `127.0.0.1:${port}`, 'x-foligraph-token': helper!.token } },
        (res) => {
          let body = '';
          res.on('data', (c: Buffer) => (body += c.toString('utf8')));
          res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
        },
      );
      req.on('error', reject);
      req.end();
    });
    expect(reply.status).toBe(503);
    expect(reply.headers['retry-after']).toBe('10');
    expect(JSON.parse(reply.body)).toMatchObject({ code: 'hosting-unavailable', error: 'GitHub is not answering: try again in a moment', retryAfter: 10 });
  });
});
