import * as nodeFs from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BrowserGit } from '../src/browser-git.js';
import type { FetchLike } from '../src/hosting-api.js';
import { fakeGitHub, fakeGitLab, type Rr } from './fake-hosting.js';
import { git, makeRepo } from './helpers.js';

describe.each(['github', 'gitlab'] as const)('The Studio in the browser through the %s API', (kind) => {
  let repo: ReturnType<typeof makeRepo>;
  let bg: BrowserGit;
  let api: FetchLike;
  let calls = 0;
  const options = () => ({
    fs: nodeFs,
    dir: join(repo.dir, 'browser', 'acme'),
    url: kind === 'github' ? 'https://github.com/acme/content' : 'https://gitlab.com/acme/content',
    token: 'secret-token',
    apiBase: 'http://api.test',
    graphql: 'http://api.test/graphql',
    fetch: ((u: string, i?: RequestInit) => {
      calls++;
      return api(u, i);
    }) as FetchLike,
  });

  const mergeInOrigin = (branch: string) => {
    git(repo.work, 'fetch', '-q', 'origin');
    git(repo.work, 'checkout', '-q', 'main');
    git(repo.work, 'reset', '-q', '--hard', 'origin/main');
    git(repo.work, 'merge', '-q', '--no-ff', '--no-edit', `origin/${branch}`);
    git(repo.work, 'push', '-q', 'origin', 'main');
    git(repo.origin, 'update-ref', '-d', `refs/heads/${branch}`);
  };

  beforeAll(async () => {
    repo = makeRepo();
    const rrs = new Map<number, Rr>();
    api = kind === 'github' ? fakeGitHub(repo.origin, rrs, mergeInOrigin) : fakeGitLab(repo.origin, rrs, mergeInOrigin);
    bg = await BrowserGit.open(options());
  }, 30_000);

  afterAll(() => repo?.cleanup());

  it('downloads the files the Studio reads of main, which stays read-only', async () => {
    expect(await bg.session()).toMatchObject({ branch: 'main', mainBranch: 'main', hostingToken: true, dirty: false, hosting: { kind } });
    expect(await bg.files.readText('content/home/meta.json')).toContain('"Acme"');
    await bg.files.writeText('content/home/meta.json', '{"type":"Page","fields":{"title":"On main"}}');
    expect((await bg.session()).dirty).toBe(true);
    await expect(bg.commit({ message: 'no' })).rejects.toMatchObject({ code: 'on-main' });
    await bg.files.writeText('content/home/meta.json', nodeFs.readFileSync(join(repo.work, 'content/home/meta.json'), 'utf8'));
    expect((await bg.session()).dirty).toBe(false);
  });

  it('commits a change straight to its branch in the git hosting', async () => {
    await bg.startChange('spring');
    expect((await bg.session()).branch).toBe('change/spring');
    await bg.files.writeText('content/home/meta.json', JSON.stringify({ type: 'Page', fields: { title: 'Acme', summary: 'Spring is here.' } }, null, 2) + '\n');
    await bg.files.writeText('content/home/spring/meta.json', JSON.stringify({ type: 'Page', fields: { title: 'Spring' } }, null, 2) + '\n');
    const r = await bg.commit({ message: 'Spring page' });
    expect(r).toEqual({ commit: expect.stringMatching(/^[0-9a-f]{40}$/), pushed: true });
    expect(git(repo.origin, 'rev-parse', 'refs/heads/change/spring').trim()).toBe(r.commit);
    expect(git(repo.origin, 'show', 'change/spring:content/home/spring/meta.json')).toContain('Spring');
    expect((await bg.session()).dirty).toBe(false);
    expect(await bg.commit({ message: 'nothing' })).toEqual({ commit: null, pushed: false });
    expect(await bg.listChanges()).toEqual([expect.objectContaining({ name: 'spring', state: 'draft', local: true, ahead: 1 })]);
  });

  it('reads a change and the version it began from', async () => {
    const head = await bg.changeFiles('spring', 'head');
    const base = await bg.changeFiles('spring', 'base');
    expect(head.files['content/home/spring/meta.json']).toContain('Spring');
    expect(base.files['content/home/spring/meta.json']).toBeUndefined();
    expect(base.files['content/home/meta.json']).toContain('Welcome to Acme.');
    expect(Object.keys(head.files)).toContain('foligraph.config.json');
  });

  it('refuses a commit when the branch moved on in the git hosting, and leaves the other commit alone', async () => {
    const tip = git(repo.origin, 'rev-parse', 'change/spring').trim();
    const other = git(repo.origin, '-c', 'user.name=Elsewhere', '-c', 'user.email=elsewhere@example.com', 'commit-tree', `${tip}^{tree}`, '-p', tip, '-m', 'Elsewhere').trim();
    git(repo.origin, 'update-ref', 'refs/heads/change/spring', other);
    const before = await bg.files.readText('content/home/spring/meta.json');
    await bg.files.writeText('content/home/spring/meta.json', '{"type":"Page","fields":{"title":"Spring!"}}\n');
    await expect(bg.commit({ message: 'late' })).rejects.toMatchObject({ status: 409, code: 'push-failed' });
    expect(git(repo.origin, 'rev-parse', 'change/spring').trim()).toBe(other);
    expect(await bg.files.readText('content/home/spring/meta.json')).toContain('Spring!');
    git(repo.origin, 'update-ref', 'refs/heads/change/spring', tip);
    await bg.files.writeText('content/home/spring/meta.json', before);
  });

  it('merges main into the change field by field and asks only about the field changed on both sides', async () => {
    git(repo.work, 'fetch', '-q', 'origin');
    git(repo.work, 'checkout', '-q', 'main');
    git(repo.work, 'reset', '-q', '--hard', 'origin/main');
    nodeFs.writeFileSync(
      join(repo.work, 'content/home/meta.json'),
      JSON.stringify({ type: 'Page', fields: { title: 'Acme Inc.', summary: 'Welcome to Acme.', motto: 'Make things' } }, null, 2) + '\n',
    );
    nodeFs.writeFileSync(join(repo.work, 'content/home/about/meta.json'), JSON.stringify({ type: 'Page', fields: { title: 'About Acme' } }, null, 2) + '\n');
    nodeFs.writeFileSync(join(repo.work, 'README.md'), '# Acme content\n');
    git(repo.work, 'add', '-A');
    git(repo.work, 'commit', '-q', '-m', 'Rename on main');
    git(repo.work, 'push', '-q', 'origin', 'main');
    const main = git(repo.origin, 'rev-parse', 'main').trim();

    await bg.files.writeText('content/home/meta.json', JSON.stringify({ type: 'Page', fields: { title: 'Acme Spring', summary: 'Spring is here.' } }, null, 2) + '\n');
    await bg.commit({ message: 'Spring title' });

    const u = await bg.update('spring');
    expect(u.commit).toBeNull();
    expect(u.conflicts).toEqual([{ entry: 'home', field: 'title', file: 'content/home/meta.json', ours: 'Acme Spring', theirs: 'Acme Inc.' }]);
    expect(await bg.files.readText('content/home/about/meta.json')).toContain('About Acme');
    await expect(bg.commit({ message: 'x' })).rejects.toMatchObject({ code: 'conflict' });

    const r = await bg.resolve('spring', { resolutions: [{ file: 'content/home/meta.json', field: 'title', value: 'Acme Inc. Spring' }] });
    expect(r.conflicts).toBeUndefined();
    expect(r.pushed).toBe(true);
    const meta = JSON.parse(git(repo.origin, 'show', 'change/spring:content/home/meta.json'));
    expect(meta.fields).toEqual({ title: 'Acme Inc. Spring', summary: 'Spring is here.', motto: 'Make things' });
    // A file the Studio does not read comes from main too.
    expect(git(repo.origin, 'show', 'change/spring:README.md')).toBe('# Acme content\n');
    expect(git(repo.origin, 'show', 'change/spring:content/home/spring/meta.json')).toContain('Spring');
    const parents = git(repo.origin, 'log', '-1', '--format=%P', 'change/spring').trim().split(' ');
    // GitHub: a merge commit; GitLab: one commit on top of main.
    expect(parents).toEqual(kind === 'github' ? [expect.any(String), main] : [main]);
    expect((await bg.session()).dirty).toBe(false);
    expect(await bg.update('spring')).toEqual({ commit: null, pushed: false });
  });

  it('opens the review request, and after the merge main has the change', async () => {
    expect((await bg.submit('spring', { title: 'Spring' })).state).toBe('open');
    expect((await bg.listChanges())[0]).toMatchObject({ name: 'spring', state: 'in-review' });
    expect((await bg.merge('spring')).state).toBe('merged');
    expect((await bg.session()).branch).toBe('main');
    expect(await bg.files.readText('content/home/spring/meta.json')).toContain('Spring');
    expect(await bg.listChanges()).toEqual([]);
  });

  it('discards a change: its branch goes in the git hosting', async () => {
    await bg.startChange('winter');
    await bg.files.writeText('content/home/winter/meta.json', '{"type":"Page","fields":{"title":"Winter"}}\n');
    await bg.commit({ message: 'Winter' });
    expect(git(repo.origin, 'branch', '--list', 'change/winter').trim()).toBe('change/winter');
    await bg.discard('winter');
    expect(git(repo.origin, 'branch', '--list', 'change/winter').trim()).toBe('');
    expect((await bg.session()).branch).toBe('main');
    await expect(bg.files.readText('content/home/winter/meta.json')).rejects.toThrow();
  });

  it('opens the files kept in the browser again without downloading them', async () => {
    calls = 0;
    const again = await BrowserGit.open(options());
    expect(calls).toBe(0);
    expect((await again.session()).branch).toBe('main');
    expect(await again.files.readText('content/home/meta.json')).toContain('Acme Inc. Spring');
  });
});
