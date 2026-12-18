import { describe, expect, it } from 'vitest';
import { findHostingToken, HostingClient, parseCheckFindings, parseRemoteUrl, type FetchLike } from '../src/index.js';
import { fencedBlocks } from '../src/hosting-api.js';

interface Call {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

/** A fake fetch answering by "METHOD path" (path without the API base, query included or not). */
function fakeFetch(routes: Record<string, unknown | ((body: unknown) => [number, unknown])>, base: string) {
  const calls: Call[] = [];
  const fetch: FetchLike = async (url, init) => {
    const method = init?.method ?? 'GET';
    const body = init?.body ? JSON.parse(String(init.body)) : undefined;
    calls.push({ method, url, headers: init?.headers as Record<string, string>, body });
    const path = url.slice(base.length);
    const key = [`${method} ${path}`, `${method} ${path.split('?')[0]}`].find((k) => k in routes);
    if (!key) return new Response(JSON.stringify({ message: 'Not Found' }), { status: 404 });
    const r = routes[key];
    const [status, data] = typeof r === 'function' ? (r as (b: unknown) => [number, unknown])(body) : [200, r];
    return new Response(data === null ? null : JSON.stringify(data), { status: status as number });
  };
  return { fetch, calls };
}

describe('parseRemoteUrl', () => {
  it('reads GitHub and GitLab remotes in ssh and https form', () => {
    expect(parseRemoteUrl('git@github.com:acme/acme-content.git')).toEqual({ kind: 'github', owner: 'acme', repo: 'acme-content', host: 'github.com' });
    expect(parseRemoteUrl('https://github.com/acme/acme-content')).toEqual({ kind: 'github', owner: 'acme', repo: 'acme-content', host: 'github.com' });
    expect(parseRemoteUrl('ssh://git@github.com/acme/acme-content.git')).toEqual({ kind: 'github', owner: 'acme', repo: 'acme-content', host: 'github.com' });
    expect(parseRemoteUrl('https://x-access-token@github.example.com/acme/site.git/')).toEqual({
      kind: 'github',
      owner: 'acme',
      repo: 'site',
      host: 'github.example.com',
    });
    expect(parseRemoteUrl('git@gitlab.com:acme/web/acme-content.git')).toEqual({ kind: 'gitlab', owner: 'acme/web', repo: 'acme-content', host: 'gitlab.com' });
    expect(parseRemoteUrl('ssh://git@gitlab.acme.dev:2222/group/sub/content.git')).toEqual({
      kind: 'gitlab',
      owner: 'group/sub',
      repo: 'content',
      host: 'gitlab.acme.dev',
    });
    expect(parseRemoteUrl('https://gitlab.acme.dev:8443/group/content.git')).toEqual({ kind: 'gitlab', owner: 'group', repo: 'content', host: 'gitlab.acme.dev:8443' });
    expect(parseRemoteUrl('git@code.acme.dev:group/content.git')).toBeNull();
    expect(parseRemoteUrl('git@code.acme.dev:group/content.git', 'gitlab')).toMatchObject({ kind: 'gitlab', host: 'code.acme.dev' });
    expect(parseRemoteUrl('/srv/git/content.git')).toBeNull();
  });
});

describe('findHostingToken', () => {
  const gh = { kind: 'github' as const, owner: 'acme', repo: 'c', host: 'github.com' };
  const gl = { kind: 'gitlab' as const, owner: 'acme', repo: 'c', host: 'gitlab.com' };
  it('takes the environment first, then the gh / glab CLI', async () => {
    const calls: string[][] = [];
    const exec = async (cmd: string, args: string[]) => {
      calls.push([cmd, ...args]);
      return cmd === 'gh' ? 'gho_fromcli1234\n' : args[0] === 'auth' ? '' : 'glpat-fromconfig\n';
    };
    expect(await findHostingToken(gh, { env: { GH_TOKEN: 'ghp_env' }, exec })).toBe('ghp_env');
    expect(calls).toEqual([]);
    expect(await findHostingToken(gh, { env: {}, exec })).toBe('gho_fromcli1234');
    expect(calls[0]).toEqual(['gh', 'auth', 'token', '--hostname', 'github.com']);
    expect(await findHostingToken(gl, { env: { GITLAB_TOKEN: 'glpat-env' }, exec })).toBe('glpat-env');
    expect(await findHostingToken(gl, { env: {}, exec })).toBe('glpat-fromconfig');
    expect(calls.at(-1)).toEqual(['glab', 'config', 'get', 'token', '--host', 'gitlab.com']);
    expect(await findHostingToken(gh, { env: {}, exec: async () => '' })).toBeNull();
  });

  it('refuses API calls without a token, with the CLI to sign in with', async () => {
    const client = new HostingClient(gh, { token: null, fetch: async () => new Response('{}') });
    await expect(client.getReviewRequest(1)).rejects.toMatchObject({ code: 'no-token', status: 401 });
  });
});

describe('HostingClient on GitHub', () => {
  const API = 'https://api.github.com';
  const R = '/repos/acme/acme-content';
  const pr = {
    number: 7,
    html_url: 'https://github.com/acme/acme-content/pull/7',
    title: 'Spring campaign',
    state: 'open',
    merged: false,
    mergeable: true,
    mergeable_state: 'blocked',
    head: { ref: 'change/spring-campaign', sha: 'abc123' },
    requested_reviewers: [{ login: 'carol' }],
    requested_teams: [{ slug: 'editors' }],
  };
  const routes = {
    [`POST ${R}/pulls`]: () => [201, { number: 7 }] as [number, unknown],
    [`GET ${R}/pulls/7`]: pr,
    [`GET ${R}/pulls/7/reviews`]: [
      { user: { login: 'alice' }, state: 'APPROVED', submitted_at: '2026-12-01T10:00:00Z' },
      { user: { login: 'alice' }, state: 'COMMENTED', submitted_at: '2026-12-01T11:00:00Z' },
      { user: { login: 'bob' }, state: 'CHANGES_REQUESTED', submitted_at: '2026-12-01T12:00:00Z' },
    ],
    [`GET ${R}/issues/7/comments`]: [{ user: { login: 'bob' }, body: 'Title too long', created_at: '2026-12-01T12:00:00Z' }],
    [`GET ${R}/pulls/7/comments`]: [{ user: { login: 'bob' }, body: 'typo', created_at: '2026-12-01T12:01:00Z', path: 'content/home/meta.json' }],
    [`GET ${R}/commits/abc123/check-runs`]: {
      check_runs: [
        {
          name: 'foligraph check',
          status: 'completed',
          conclusion: 'failure',
          html_url: 'https://github.com/acme/acme-content/runs/1',
          output: { text: '```json\n{"findings":[{"entry":"home","field":"title","message":"too long","code":"x"}]}\n```' },
        },
        { name: 'build', status: 'in_progress', conclusion: null },
      ],
    },
    [`GET ${R}/commits/abc123/status`]: { statuses: [{ context: 'ci/legacy', state: 'success', target_url: 'https://ci' }] },
  };

  it('opens a pull request from the change branch to main', async () => {
    const { fetch, calls } = fakeFetch(routes, API);
    const client = HostingClient.fromRemote('git@github.com:acme/acme-content.git', { fetch, token: 'gho_x' })!;
    const rr = await client.openReviewRequest({ branch: 'change/spring-campaign', base: 'main', title: 'Spring campaign', body: 'New title' });
    const open = calls[0]!;
    expect(open.method).toBe('POST');
    expect(open.url).toBe(`${API}${R}/pulls`);
    expect(open.body).toEqual({ title: 'Spring campaign', head: 'change/spring-campaign', base: 'main', body: 'New title' });
    expect(open.headers.Authorization).toBe('Bearer gho_x');
    expect(open.headers.Accept).toBe('application/vnd.github+json');
    expect(rr.number).toBe(7);
  });

  it('maps reviews, comments, checks and missing approvals', async () => {
    const { fetch } = fakeFetch(routes, API);
    const client = HostingClient.fromRemote('https://github.com/acme/acme-content.git', { fetch, token: 'gho_x' })!;
    const rr = await client.getReviewRequest(7);
    expect(rr).toMatchObject({ number: 7, url: pr.html_url, title: 'Spring campaign', state: 'open', mergeable: 'blocked' });
    expect(rr.reviews).toEqual([
      { author: 'alice', state: 'approved', submittedAt: '2026-12-01T10:00:00Z' },
      { author: 'bob', state: 'changes-requested', submittedAt: '2026-12-01T12:00:00Z' },
      { author: 'carol', state: 'pending' },
      { author: 'acme/editors', state: 'pending' },
    ]);
    expect(rr.missingApprovals).toEqual(['carol', 'acme/editors', 'bob']);
    expect(rr.comments).toEqual([
      { author: 'bob', body: 'Title too long', createdAt: '2026-12-01T12:00:00Z' },
      { author: 'bob', body: 'typo', createdAt: '2026-12-01T12:01:00Z', path: 'content/home/meta.json' },
    ]);
    expect(rr.checks).toEqual([
      {
        name: 'foligraph check',
        status: 'failure',
        url: 'https://github.com/acme/acme-content/runs/1',
        findings: [{ entry: 'home', field: 'title', message: 'too long' }],
      },
      { name: 'build', status: 'in-progress' },
      { name: 'ci/legacy', status: 'success', url: 'https://ci' },
    ]);
  });

  it('finds the review request of a branch, merges, closes and reopens', async () => {
    const { fetch, calls } = fakeFetch(
      {
        ...routes,
        [`GET ${R}/pulls?state=all&per_page=100&head=acme%3Achange%2Fspring-campaign`]: [
          { ...pr, number: 3, state: 'closed', merged_at: null },
          pr,
        ],
        [`PUT ${R}/pulls/7/merge`]: { merged: true },
        [`DELETE ${R}/git/refs/heads/change/spring-campaign`]: () => [204, null] as [number, unknown],
        [`PATCH ${R}/pulls/7`]: { number: 7 },
      },
      API,
    );
    const client = HostingClient.fromRemote('git@github.com:acme/acme-content.git', { fetch, token: 'gho_x' })!;
    expect(await client.findReviewRequest('change/spring-campaign')).toEqual({
      number: 7,
      url: pr.html_url,
      title: 'Spring campaign',
      state: 'open',
      branch: 'change/spring-campaign',
    });
    await client.merge(7, 'change/spring-campaign');
    expect(calls.some((c) => c.method === 'PUT' && c.url.endsWith('/pulls/7/merge'))).toBe(true);
    expect(calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/git/refs/heads/change/spring-campaign'))).toBe(true);
    await client.close(7);
    expect(calls.at(-1)).toMatchObject({ method: 'PATCH', body: { state: 'closed' } });
    await client.reopen(7);
    expect(calls.find((c) => c.method === 'PATCH' && (c.body as { state: string }).state === 'open')).toBeTruthy();
  });

  it("passes the hosting's refusal on as detail", async () => {
    const { fetch } = fakeFetch(
      { [`POST ${R}/pulls`]: () => [422, { message: 'Validation Failed', errors: [{ message: 'No commits between main and change/x' }] }] as [number, unknown] },
      API,
    );
    const client = new HostingClient({ kind: 'github', owner: 'acme', repo: 'acme-content', host: 'github.com' }, { fetch, token: 't' });
    await expect(client.openReviewRequest({ branch: 'change/x', base: 'main', title: 'x' })).rejects.toMatchObject({
      code: 'hosting-refused',
      detail: 'Validation Failed: No commits between main and change/x',
    });
  });
});

describe('HostingClient on GitLab', () => {
  const API = 'https://gitlab.com/api/v4';
  const P = '/projects/acme%2Fweb%2Facme-content';
  const mr = {
    iid: 12,
    web_url: 'https://gitlab.com/acme/web/acme-content/-/merge_requests/12',
    title: 'Spring campaign',
    state: 'opened',
    source_branch: 'change/spring-campaign',
    sha: 'def456',
    detailed_merge_status: 'not_approved',
    reviewers: [{ username: 'alice' }, { username: 'bob' }],
  };

  it('opens a merge request and maps approvals, notes and statuses', async () => {
    const { fetch, calls } = fakeFetch(
      {
        [`POST ${P}/merge_requests`]: () => [201, { iid: 12 }] as [number, unknown],
        [`GET ${P}/merge_requests/12`]: mr,
        [`GET ${P}/merge_requests/12/approvals`]: { approvals_left: 1, approved_by: [{ user: { username: 'alice' } }], suggested_approvers: [] },
        [`GET ${P}/merge_requests/12/notes`]: [
          { system: true, body: 'added 1 commit', author: { username: 'alice' }, created_at: '2026-12-01T09:00:00Z' },
          { system: false, body: 'Looks good', author: { username: 'alice' }, created_at: '2026-12-01T10:00:00Z' },
          { system: false, body: 'typo', author: { username: 'bob' }, created_at: '2026-12-01T11:00:00Z', position: { new_path: 'content/home/index.md' } },
        ],
        [`GET ${P}/repository/commits/def456/statuses`]: [
          { name: 'foligraph-check', status: 'success', target_url: 'https://gitlab.com/j/1' },
          { name: 'foligraph-check', status: 'failed' },
          { name: 'lint', status: 'running' },
        ],
      },
      API,
    );
    const client = HostingClient.fromRemote('git@gitlab.com:acme/web/acme-content.git', { fetch, token: 'glpat-x' })!;
    const rr = await client.openReviewRequest({ branch: 'change/spring-campaign', base: 'main', title: 'Spring campaign' });
    expect(calls[0]).toMatchObject({
      method: 'POST',
      url: `${API}${P}/merge_requests`,
      body: { source_branch: 'change/spring-campaign', target_branch: 'main', title: 'Spring campaign', description: '', remove_source_branch: true },
    });
    expect(rr).toMatchObject({ number: 12, state: 'open', mergeable: 'blocked', missingApprovals: ['bob'] });
    expect(rr.reviews).toEqual([
      { author: 'alice', state: 'approved' },
      { author: 'bob', state: 'pending' },
    ]);
    expect(rr.comments).toEqual([
      { author: 'alice', body: 'Looks good', createdAt: '2026-12-01T10:00:00Z' },
      { author: 'bob', body: 'typo', createdAt: '2026-12-01T11:00:00Z', path: 'content/home/index.md' },
    ]);
    expect(rr.checks).toEqual([
      { name: 'foligraph-check', status: 'success', url: 'https://gitlab.com/j/1' },
      { name: 'lint', status: 'in-progress' },
    ]);
  });

  it('uses approval rules when the instance has them', async () => {
    const { fetch } = fakeFetch(
      {
        [`GET ${P}/merge_requests/12`]: { ...mr, detailed_merge_status: 'mergeable' },
        [`GET ${P}/merge_requests/12/approvals`]: { approvals_left: 0, approved_by: [{ user: { username: 'alice' } }] },
        [`GET ${P}/merge_requests/12/approval_state`]: {
          rules: [
            { name: 'Editors', approved: true, eligible_approvers: [{ username: 'alice' }] },
            { name: 'Legal', approved: false, eligible_approvers: [{ username: 'dan' }, { username: 'alice' }] },
            { name: 'Code owners', approved: false, eligible_approvers: [] },
          ],
        },
        [`GET ${P}/merge_requests/12/notes`]: [],
      },
      API,
    );
    const client = HostingClient.fromRemote('https://gitlab.com/acme/web/acme-content.git', { fetch, token: 'glpat-x' })!;
    const rr = await client.getReviewRequest(12);
    expect(rr.missingApprovals).toEqual(['dan', 'Code owners']);
    expect(rr.mergeable).toBe('clean');
  });
});

describe('parseCheckFindings', () => {
  it('reads findings as JSON or in a fenced block, else nothing', () => {
    expect(parseCheckFindings('[{"message":"m","entry":"home"}]')).toEqual([{ message: 'm', entry: 'home' }]);
    expect(parseCheckFindings('3 errors\n```json\n{"findings":[{"message":"m","field":"title"}]}\n```')).toEqual([{ message: 'm', field: 'title' }]);
    expect(parseCheckFindings('All good')).toBeUndefined();
  });

  it('reads the fenced blocks in linear time, also of a text of many unclosed fences', () => {
    expect(fencedBlocks('a\n```json\n[1]\n```\nb\n```\n[2]```')).toEqual(['[1]\n', '[2]']);
    expect(fencedBlocks('```json')).toEqual([]);
    const text = '```json'.repeat(50_000);
    const started = performance.now();
    expect(parseCheckFindings(text)).toBeUndefined();
    expect(performance.now() - started).toBeLessThan(200);
  });
});
