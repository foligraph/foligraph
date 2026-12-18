import { chmodSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { GitService, HelperError, Workspace } from '../src/index.js';
import { git, makeRepo } from './helpers.js';

const META = 'content/home/meta.json';

function editMeta(work: string, fields: Record<string, unknown>, relations?: Record<string, unknown>) {
  const p = join(work, META);
  const meta = JSON.parse(readFileSync(p, 'utf8'));
  meta.fields = { ...meta.fields, ...fields };
  if (relations) meta.relations = { ...meta.relations, ...relations };
  writeFileSync(p, JSON.stringify(meta, null, 2) + '\n');
}

describe('GitService', () => {
  let cleanup: (() => void) | undefined;
  afterEach(() => cleanup?.());

  it('starts a change, commits and pushes it', async () => {
    const repo = makeRepo();
    cleanup = repo.cleanup;
    const g = new GitService(repo.work);
    expect(await g.currentBranch()).toBe('main');

    expect(await g.startChange('spring-campaign')).toBe('change/spring-campaign');
    expect(await g.currentBranch()).toBe('change/spring-campaign');
    await expect(g.startChange('spring-campaign')).rejects.toMatchObject({ code: 'exists' });
    await expect(g.startChange('Bad Name')).rejects.toMatchObject({ code: 'invalid-name' });

    editMeta(repo.work, { title: 'Acme Spring' });
    writeFileSync(join(repo.work, 'content/home/index.md'), 'Spring!\n');
    expect(await g.isDirty()).toBe(true);
    // Only the given path is committed.
    const sha = await g.commit('Spring title', [META]);
    expect(sha).toMatch(/^[0-9a-f]{40}$/);
    expect(await g.changedPaths()).toEqual(['content/home/index.md']);
    expect(await g.commit('Nothing', [META])).toBeNull();

    await g.push();
    expect(await g.remoteBranchExists('change/spring-campaign')).toBe(true);
    expect(git(repo.origin, 'log', '--format=%s', 'change/spring-campaign', '-1').trim()).toBe('Spring title');
    // main stays untouched
    expect(git(repo.origin, 'log', '--format=%s', 'main', '-1').trim()).toBe('Initial content');

    const changes = await g.listChangeBranches();
    expect(changes).toEqual([{ name: 'spring-campaign', branch: 'change/spring-campaign', local: true, remote: true, ahead: 1 }]);

    await expect(g.checkout('feature/x')).rejects.toMatchObject({ code: 'invalid-branch' });
  });

  it('refuses to push main and reports a push the hosting denies with its message', async () => {
    const repo = makeRepo();
    cleanup = repo.cleanup;
    const g = new GitService(repo.work);
    await expect(g.push('main')).rejects.toMatchObject({ code: 'on-main' });

    const hook = join(repo.origin, 'hooks', 'pre-receive');
    writeFileSync(hook, '#!/bin/sh\necho "remote: Permission to acme/acme-content.git denied to guest." >&2\nexit 1\n');
    chmodSync(hook, 0o755);
    await g.startChange('spring-campaign');
    editMeta(repo.work, { title: 'Acme Spring' });
    await g.commit('Spring title');
    const err = await g.push().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HelperError);
    expect(err).toMatchObject({ code: 'push-denied', status: 403 });
    expect((err as HelperError).detail).toContain('Permission to acme/acme-content.git denied to guest');
  });

  it('refuses a push when another editor pushed to the change first, keeping both commits', async () => {
    const repo = makeRepo();
    cleanup = repo.cleanup;
    const g = new GitService(repo.work);
    await g.startChange('spring-campaign');
    editMeta(repo.work, { title: 'Acme Spring' });
    await g.commit('Spring title');
    await g.push();
    // A second editor (another clone) pushes to the same change.
    const other = join(repo.dir, 'other');
    git(repo.dir, 'clone', '-q', '-b', 'change/spring-campaign', repo.origin, other);
    git(other, 'config', 'user.email', 'other@example.com');
    git(other, 'config', 'user.name', 'Other Editor');
    git(other, 'commit', '-q', '--allow-empty', '-m', 'Their commit');
    git(other, 'push', '-q', 'origin', 'change/spring-campaign');
    const theirs = git(other, 'rev-parse', 'HEAD').trim();

    editMeta(repo.work, { title: 'Acme Spring!' });
    const mine = await g.commit('Late title');
    const err = await g.push().catch((e: unknown) => e);
    expect(err).toMatchObject({ status: 409, code: 'push-failed' });
    expect((err as HelperError).detail).toMatch(/rejected/);
    expect(git(repo.origin, 'rev-parse', 'change/spring-campaign').trim()).toBe(theirs);
    expect(git(repo.work, 'rev-parse', 'HEAD').trim()).toBe(mine);
  });

  it('turns a conflict on content/home/meta.json into a field conflict and resolves it', async () => {
    const repo = makeRepo();
    cleanup = repo.cleanup;
    const g = new GitService(repo.work);

    // typo-fix changes the title (and the summary), and is merged to main first.
    await g.startChange('typo-fix');
    editMeta(repo.work, { title: 'ACME', summary: 'Welcome to ACME.' });
    await g.commit('Fix the name');
    await g.push();
    git(repo.work, 'checkout', '-q', 'main');
    git(repo.work, 'merge', '-q', '--no-ff', '-m', 'Merge typo-fix', 'change/typo-fix');
    git(repo.work, 'push', '-q', 'origin', 'main');
    git(repo.work, 'reset', '-q', '--hard', 'HEAD~1'); // the editor's local main is behind; origin/main is ahead

    // spring-campaign, started from the old main, changes the title too (and adds an image).
    git(repo.work, 'checkout', '-q', '-b', 'change/spring-campaign', 'HEAD');
    const img = 'a'.repeat(64) + '.jpg';
    editMeta(repo.work, { title: 'Acme Spring', image: img });
    await g.commit('Spring title');

    const merged = await g.update();
    expect(merged.commit).toBeNull();
    expect(merged.conflicts).toEqual([
      { entry: 'home', field: 'title', file: META, ours: 'Acme Spring', theirs: 'ACME' },
    ]);
    expect(await g.conflicts()).toEqual(merged.conflicts);

    await expect(g.resolve([{ file: META, field: 'summary', value: 'x' }])).rejects.toMatchObject({ code: 'invalid-request' });
    const resolved = await g.resolve([{ file: META, field: 'title', value: 'ACME Spring' }]);
    expect(resolved.remaining).toEqual([]);
    expect(resolved.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(await g.mergeInProgress()).toBe(false);

    const meta = JSON.parse(readFileSync(join(repo.work, META), 'utf8'));
    // The picked title, typo-fix's summary and spring-campaign's image.
    expect(meta).toEqual({ type: 'Page', fields: { title: 'ACME Spring', summary: 'Welcome to ACME.', image: img } });
    expect(git(repo.work, 'log', '-1', '--format=%P').trim().split(' ')).toHaveLength(2);
  });

  it('merges fields changed on one side each without asking', async () => {
    const repo = makeRepo();
    cleanup = repo.cleanup;
    const g = new GitService(repo.work);
    await g.startChange('typo-fix');
    editMeta(repo.work, { title: 'ACME' });
    await g.commit('Fix the name');
    git(repo.work, 'checkout', '-q', 'main');
    git(repo.work, 'merge', '-q', '--no-ff', '-m', 'Merge typo-fix', 'change/typo-fix');
    git(repo.work, 'push', '-q', 'origin', 'main');
    git(repo.work, 'checkout', '-q', '-b', 'change/summary', 'HEAD~1');
    editMeta(repo.work, { summary: 'Hello.' });
    await g.commit('New summary');
    const r = await g.update();
    expect(r.conflicts).toEqual([]);
    expect(r.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(JSON.parse(readFileSync(join(repo.work, META), 'utf8')).fields).toEqual({ title: 'ACME', summary: 'Hello.' });
  });

  it('merges edges relation by relation: different relations without asking, the same one as a conflict', async () => {
    const repo = makeRepo();
    cleanup = repo.cleanup;
    const g = new GitService(repo.work);
    await g.startChange('author');
    editMeta(repo.work, {}, { author: ['home/authors/jane'], related: ['home/about'] });
    await g.commit('Set the author');
    git(repo.work, 'checkout', '-q', 'main');
    git(repo.work, 'merge', '-q', '--no-ff', '-m', 'Merge author', 'change/author');
    git(repo.work, 'push', '-q', 'origin', 'main');
    git(repo.work, 'checkout', '-q', '-b', 'change/links', 'HEAD~1');
    editMeta(repo.work, {}, { links: ['home/blog'], related: ['home/blog'] });
    await g.commit('Links');
    const r = await g.update();
    expect(r.conflicts).toEqual([{ entry: 'home', field: 'relations.related', file: META, ours: ['home/blog'], theirs: ['home/about'] }]);
    const resolved = await g.resolve([{ file: META, field: 'relations.related', value: ['home/about', 'home/blog'] }]);
    expect(resolved.remaining).toEqual([]);
    expect(JSON.parse(readFileSync(join(repo.work, META), 'utf8')).relations).toEqual({
      links: ['home/blog'],
      related: ['home/about', 'home/blog'],
      author: ['home/authors/jane'],
    });
  });
});

describe('Workspace changes', () => {
  let cleanup: (() => void) | undefined;
  afterEach(() => cleanup?.());

  it('commits an uploaded drawing with the entry that refers to it, when the assets are a folder of the repository', async () => {
    const repo = makeRepo();
    cleanup = repo.cleanup;
    const config = join(repo.work, 'foligraph.config.json');
    writeFileSync(config, JSON.stringify({ ...JSON.parse(readFileSync(config, 'utf8')), assets: { store: 'assets' } }));
    git(repo.work, 'commit', '-q', '-am', 'Assets in a folder');
    git(repo.work, 'push', '-q', 'origin', 'main'); // a change starts from the pushed main
    const s3Client = { send: async () => Promise.reject(new Error('a folder store must not reach for S3')) };
    const ws = await Workspace.open({ root: repo.work, hosting: null, s3Client });
    expect((await ws.session()).assets).toBe(true); // no cloud credentials needed
    await ws.startChange('pictures');
    const { key } = await ws.uploadAsset(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'), 'hero.svg');
    editMeta(repo.work, { title: 'With a picture' });
    await ws.commit({ message: 'Picture', paths: [META] });
    expect(git(repo.work, 'show', '--name-only', '--format=', 'HEAD').trim().split('\n').sort()).toEqual([`assets/${key}`, META]);
    expect((await ws.session()).dirty).toBe(false);
  });

  it('commits drafts on the change branch only, updates and resolves through the workspace', async () => {
    const repo = makeRepo();
    cleanup = repo.cleanup;
    const ws = await Workspace.open({ root: repo.work, hosting: null, credentialsCheck: async () => false });

    editMeta(repo.work, { title: 'On main' });
    await expect(ws.commit({ message: 'x' })).rejects.toMatchObject({ code: 'on-main' });
    git(repo.work, 'checkout', '-q', '--', META);

    const started = await ws.startChange('spring-campaign');
    expect(started).toMatchObject({ name: 'spring-campaign', branch: 'change/spring-campaign', state: 'draft', local: true, ahead: 0 });
    editMeta(repo.work, { title: 'Acme Spring' });
    const committed = await ws.commit({ message: 'Spring title' });
    expect(committed.pushed).toBe(true);
    expect(committed.commit).toMatch(/^[0-9a-f]{40}$/);

    const session = await ws.session();
    expect(session).toMatchObject({ branch: 'change/spring-campaign', mainBranch: 'main', branchPrefix: 'change/', hosting: null, dirty: false });

    // typo-fix lands on main in the meantime (from another clone).
    git(repo.work, 'checkout', '-q', 'main');
    await ws.startChange('typo-fix');
    editMeta(repo.work, { title: 'ACME' });
    await ws.commit({ message: 'Fix the name' });
    git(repo.work, 'checkout', '-q', 'main');
    git(repo.work, 'merge', '-q', '--no-ff', '-m', 'Merge typo-fix', 'change/typo-fix');
    git(repo.work, 'push', '-q', 'origin', 'main');

    const updated = await ws.update('spring-campaign');
    expect(updated.conflicts).toEqual([{ entry: 'home', field: 'title', file: META, ours: 'Acme Spring', theirs: 'ACME' }]);
    expect(await ws.conflicts('spring-campaign')).toHaveLength(1);
    expect(await ws.conflicts('typo-fix')).toEqual([]);
    const resolved = await ws.resolve('spring-campaign', { resolutions: [{ file: META, field: 'title', value: 'Acme Spring' }] });
    expect(resolved.pushed).toBe(true);
    expect(git(repo.origin, 'rev-parse', 'change/spring-campaign').trim()).toBe(resolved.commit);

    const list = await ws.listChanges();
    expect(list.map((c) => [c.name, c.state])).toEqual([
      ['spring-campaign', 'draft'],
      ['typo-fix', 'draft'],
    ]);

    // Discard without a hosting: the branch is deleted here and in the remote.
    await ws.discard('typo-fix');
    expect(git(repo.work, 'branch', '--list', 'change/typo-fix').trim()).toBe('');
    expect(git(repo.origin, 'branch', '--list', 'change/typo-fix').trim()).toBe('');
    await expect(ws.discard('typo-fix')).rejects.toMatchObject({ code: 'not-found' });
  });

  it('reads another change and where it left main from git, and leaves the working copy alone', async () => {
    const repo = makeRepo();
    cleanup = repo.cleanup;
    const ws = await Workspace.open({ root: repo.work, hosting: null });
    const page = 'content/home/index.md';
    // The other change: a page rewritten with letters of more than one byte, an entry removed, a program file added.
    await ws.startChange('other');
    writeFileSync(join(repo.work, page), 'Zażółć gęślą jaźń ✓\n');
    rmSync(join(repo.work, 'content/home/authors/jane'), { recursive: true });
    writeFileSync(join(repo.work, 'app.ts'), 'export {};\n');
    await ws.commit({ message: 'Another change' });
    // Main goes on.
    await ws.checkout('main');
    writeFileSync(join(repo.work, META), readFileSync(join(repo.work, META), 'utf8').replace(/"title": "[^"]*"/, '"title": "Published later"'));
    git(repo.work, 'commit', '-q', '-a', '-m', 'Later');
    git(repo.work, 'push', '-q', 'origin', 'main');
    // Work on a third one, not committed.
    await ws.startChange('mine');
    writeFileSync(join(repo.work, page), 'Half a thought\n');
    const before = await ws.git.headSha();

    const base = await ws.changeFiles('other', 'base');
    const head = await ws.changeFiles('other', 'head');
    expect(head.files[page]).toBe('Zażółć gęślą jaźń ✓\n');
    expect(base.files[page]).toBe(git(repo.work, 'show', `main~1:${page}`));
    expect(base.files['content/home/authors/jane/meta.json']).toBeTruthy();
    expect(head.files['content/home/authors/jane/meta.json']).toBeUndefined();
    expect(base.files[META]).not.toContain('Published later');
    expect(head.files[META]).not.toContain('Published later');
    expect(Object.keys(base.files).some((f) => f.startsWith('model/types/'))).toBe(true);
    expect(base.files['foligraph.config.json']).toBeTruthy();
    expect(head.other).toEqual(['app.ts']);

    expect(await ws.git.currentBranch()).toBe('change/mine');
    expect(await ws.git.headSha()).toBe(before);
    expect(readFileSync(join(repo.work, page), 'utf8')).toBe('Half a thought\n');

    // Of the one that is checked out, what is not committed yet counts too; only in the remote, it is still there to see.
    writeFileSync(join(repo.work, 'logo.svg'), '<svg/>');
    expect((await ws.changeFiles('mine', 'base')).other).toEqual(['logo.svg']);
    git(repo.work, 'branch', '-D', 'change/other');
    expect((await ws.changeFiles('other', 'head')).files[page]).toBe(head.files[page]);
  });

  it('says that a discarded change can no longer be shown', async () => {
    const repo = makeRepo();
    cleanup = repo.cleanup;
    const ws = await Workspace.open({ root: repo.work, hosting: null });
    await ws.startChange('gone');
    await ws.discard('gone');
    await expect(ws.changeFiles('gone', 'head')).rejects.toMatchObject({ code: 'branch-gone', status: 404 });
    await expect(ws.changeFiles('../main', 'head')).rejects.toMatchObject({ code: 'invalid-name' });
  });
});
