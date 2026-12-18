import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { check } from '../src/commands/check.js';
import { publish, removePreview } from '../src/commands/publish.js';
import { generateTypes } from '../src/commands/types.js';
import { collectAssets } from '../src/commands/assets.js';
import { describePlan, migrateRelationsCommand } from '../src/commands/migrate.js';
import { FolderStore, type Store } from '../src/store.js';
import { PUBLICATION_FORMAT, readRepository } from '@foligraph/core';
import { NodeFileSystem } from '@foligraph/core/node';

const FIXTURE = fileURLToPath(new URL('../../../fixtures/acme-content', import.meta.url));

let dir: string;
let repo: string;
let views: string;

const sh = (args: string[], cwd = repo) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const commitAll = (msg: string) => {
  sh(['add', '-A']);
  sh(['commit', '-q', '-m', msg]);
  return sh(['rev-parse', 'HEAD']);
};
const writeJson = (rel: string, value: unknown) => writeFileSync(join(repo, rel), JSON.stringify(value, null, 2) + '\n');
const readJson = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'foligraph-cli-'));
  repo = join(dir, 'acme-content');
  views = join(dir, 'views');
  cpSync(FIXTURE, repo, { recursive: true });
  sh(['init', '-q', '-b', 'main']);
  sh(['config', 'user.email', 'test@example.com']);
  sh(['config', 'user.name', 'Test']);
  commitAll('initial content');
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('foligraph check', () => {
  it('passes on valid content', async () => {
    const r = await check(repo);
    expect(r.findings).toEqual([]);
    expect(r.passed).toBe(true);
  });

  it('fails on a committed binary and names it', async () => {
    writeFileSync(join(repo, 'content/home/hero.jpg'), Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]));
    commitAll('add a binary');
    const r = await check(repo);
    expect(r.passed).toBe(false);
    expect(r.findings).toContainEqual(expect.objectContaining({ code: 'repo.binary-file', file: 'content/home/hero.jpg' }));
  });
});

describe('the old name of the configuration, cms.config.json', () => {
  it('is still read, and every check warns with the new name and the release that stops reading it', async () => {
    const config = readJson(join(repo, 'foligraph.config.json'));
    rmSync(join(repo, 'foligraph.config.json'));
    writeFileSync(join(repo, 'cms.config.json'), JSON.stringify({ ...config, contentDir: 'pages' }, null, 2));
    cpSync(join(repo, 'content'), join(repo, 'pages'), { recursive: true });
    rmSync(join(repo, 'content'), { recursive: true });
    commitAll('old configuration name');
    const r = await check(repo);
    expect(r.passed).toBe(true);
    expect(r.findings).toEqual([
      expect.objectContaining({
        code: 'config.deprecated-name',
        severity: 'warning',
        file: 'cms.config.json',
        message: expect.stringMatching(/rename it foligraph\.config\.json.*until Foligraph 1\.0\.0/),
      }),
    ]);
    const read = await readRepository(new NodeFileSystem(repo));
    expect(read.config.contentDir).toBe('pages');
    expect(read.graph.has('home')).toBe(true);
  });
});

describe('foligraph publish', () => {
  // The branch comes from CI's variables first; on a pull request's runner GITHUB_HEAD_REF names its branch, so
  // these tests, which build the branch of their own repository, read it from git.
  const CI_BRANCH = ['GITHUB_HEAD_REF', 'GITHUB_REF_NAME', 'CI_MERGE_REQUEST_SOURCE_BRANCH_NAME', 'CI_COMMIT_BRANCH'];
  beforeEach(() => CI_BRANCH.forEach((name) => vi.stubEnv(name, '')));
  afterEach(() => vi.unstubAllEnvs());

  it('publishes main and then only the views a change affects', async () => {
    const store = new FolderStore(views);
    const first = await publish({ root: repo, store });
    expect(first.prefix).toBe('main');
    expect(first.rebuilt).toEqual(['blog', 'home']);
    const pointer1 = readJson(join(views, 'main/current.json'));
    expect(pointer1.commit).toBe(first.publication);

    writeJson('content/home/about/team/meta.json', { type: 'Page', fields: { title: 'Our team' } });
    const c2 = commitAll('typo fix');
    const second = await publish({ root: repo, store });
    expect(second.rebuilt).toEqual(['home']);
    expect(second.reused).toEqual(['blog']);
    const pointer2 = readJson(join(views, 'main/current.json'));
    expect(pointer2.commit).toBe(c2);
    expect(pointer2.views.blog).toEqual(pointer1.views.blog);
    // Only the changed objects were uploaded: the home variants/fragments touched by the change and its manifest.
    expect(second.uploaded).toBeLessThan(first.uploaded);
  });

  it('keeps the previous Publication active when the upload fails halfway', async () => {
    const store = new FolderStore(views);
    const first = await publish({ root: repo, store });
    writeJson('content/home/meta.json', { type: 'Page', fields: { title: 'Acme!' } });
    commitAll('new title');
    let puts = 0;
    const flaky: Store = {
      ...store,
      url: store.url,
      get: (k) => store.get(k),
      has: (k) => store.has(k),
      list: (p) => store.list(p),
      delete: (k) => store.delete(k),
      put: async (k, b, o) => {
        if (++puts === 2) throw new Error('network down');
        return store.put(k, b, o);
      },
    };
    await expect(publish({ root: repo, store: flaky })).rejects.toThrow('network down');
    expect(readJson(join(views, 'main/current.json')).commit).toBe(first.publication);
    // The pipeline can be run again.
    const again = await publish({ root: repo, store });
    expect(readJson(join(views, 'main/current.json')).commit).toBe(again.publication);
  });

  it('refuses to publish edits that are not committed, and a commit other than the one checked out', async () => {
    const store = new FolderStore(views);
    const first = await publish({ root: repo, store });
    writeJson('content/home/meta.json', { type: 'Page', fields: { title: 'Not committed' } });
    await expect(publish({ root: repo, store })).rejects.toThrow(/not committed.*content\/home\/meta\.json/);
    const c2 = commitAll('committed now');
    await expect(publish({ root: repo, store, commit: first.publication! })).rejects.toThrow(/check that commit out first/);
    expect(readJson(join(views, 'main/current.json')).commit).toBe(first.publication);
    const second = await publish({ root: repo, store, commit: c2 });
    expect(readJson(join(views, 'main/current.json')).commit).toBe(c2);
    expect(second.publication).toBe(c2);
  });

  it('marks objects and Publication records immutable for every cache, and the pointer to be revalidated before each use', async () => {
    const store = new FolderStore(views);
    const puts: { key: string; cacheControl: string | undefined }[] = [];
    const recording: Store = {
      url: store.url,
      get: (k) => store.get(k),
      has: (k) => store.has(k),
      list: (p) => store.list(p),
      delete: (k) => store.delete(k),
      put: async (k, b, o) => {
        puts.push({ key: k, cacheControl: o?.cacheControl });
        return store.put(k, b, o);
      },
    };
    const r = await publish({ root: repo, store: recording });
    const of = (pred: (k: string) => boolean) => [...new Set(puts.filter((p) => pred(p.key)).map((p) => p.cacheControl))];
    expect(puts.filter((p) => p.key.startsWith('main/objects/')).length).toBe(r.uploaded);
    expect(of((k) => k.startsWith('main/objects/'))).toEqual(['public, max-age=31536000, immutable']);
    expect(of((k) => k === `main/publications/${r.publication}.json`)).toEqual(['public, max-age=31536000, immutable']);
    expect(of((k) => k.endsWith('.deps.json'))).toEqual(['no-store']);
    expect(of((k) => k === 'main/current.json')).toEqual(['no-cache']);
    expect(puts.at(-1)!.key).toBe('main/current.json');
  });

  it('writes the format of the Publication into its pointer, and builds a pointer of another format again in full', async () => {
    const store = new FolderStore(views);
    await publish({ root: repo, store });
    const pointer = readJson(join(views, 'main/current.json'));
    expect(pointer.format).toBe(PUBLICATION_FORMAT);
    writeFileSync(join(views, 'main/current.json'), JSON.stringify({ ...pointer, format: PUBLICATION_FORMAT + 1 }));
    writeJson('content/home/about/team/meta.json', { type: 'Page', fields: { title: 'Our team' } });
    commitAll('typo fix');
    const again = await publish({ root: repo, store });
    expect(again.rebuilt).toEqual(['blog', 'home']);
    expect(readJson(join(views, 'main/current.json')).format).toBe(PUBLICATION_FORMAT);
  });

  it('refuses to publish content that fails its checks', async () => {
    writeJson('content/home/blog/post-1/meta.json', { type: 'Article', fields: { title: 'x' }, relations: { author: ['home/authors/john'] } });
    commitAll('broken link');
    await expect(publish({ root: repo, store: new FolderStore(views) })).rejects.toThrow(/broken|does not exist/);
  });

  it('makes no preview when live preview is disabled, and one under preview/<change> when enabled', async () => {
    const store = new FolderStore(views);
    writeJson('foligraph.config.json', { publish: { preview: false } });
    commitAll('disable preview');
    sh(['checkout', '-q', '-b', 'change/spring-campaign']);
    const skipped = await publish({ root: repo, store, branch: 'change/spring-campaign' });
    expect(skipped.skipped).toMatch(/preview/);

    writeJson('foligraph.config.json', { publish: { preview: true } });
    commitAll('enable preview');
    const preview = await publish({ root: repo, store, branch: 'change/spring-campaign' });
    expect(preview.prefix).toBe('preview/spring-campaign');
    expect(readJson(join(views, 'preview/spring-campaign/current.json')).branch).toBe('change/spring-campaign');

    const removed = await removePreview({ root: repo, change: 'spring-campaign', store });
    expect(removed.deleted).toBeGreaterThan(0);
    await expect(store.get('preview/spring-campaign/current.json')).resolves.toBeUndefined();
  });
});

describe('foligraph types', () => {
  it('generates the type of a content type added to the metamodel', async () => {
    writeJson('model/types/Event.json', { name: 'Event', fields: [{ name: 'date', type: 'date', required: true }] });
    const r = await readRepository(new NodeFileSystem(repo));
    const text = generateTypes(r.metamodel, r.views);
    expect(text).toContain('export interface EventFields {\n  "date": string;\n}');
    expect(text).toContain('"blog": { document: Node<"Article">[]; variants: "full" | "summary" | "list" };');
  });

  it('types the relations of each content type, their inverses and the edges\' properties', async () => {
    const r = await readRepository(new NodeFileSystem(repo));
    const text = generateTypes(r.metamodel, r.views);
    expect(text).toContain('export interface AuthorEdge {\n  /** Role */\n  "role"?: "author" | "co-author" | "editor";\n}');
    expect(text).toContain('"author"?: string | Ref | Embedded<"Author", AuthorFields, AuthorEdge>;');
    expect(text).toContain('"articles"?: Array<string | Ref | Embedded<"Article", ArticleFields, AuthorEdge>>;');
    expect(text).toContain('relations?: ArticleRelations;');
    expect(text).not.toContain('"author"?: string;'); // no reference field left
  });
});

describe('foligraph migrate relations', () => {
  it('converts reference fields and children lists, and has nothing to do afterwards', async () => {
    const article = readJson(join(repo, 'model/types/Article.json'));
    writeJson('model/types/Article.json', { ...article, fields: [...article.fields, { name: 'editor', type: 'reference', to: ['Author'] }] });
    writeJson('content/home/blog/post-2/meta.json', { type: 'Article', fields: { title: 'New rockets', editor: 'home/authors/jane' }, relations: { author: ['home/authors/jane'] } });
    expect((await check(repo)).findings).toContainEqual(expect.objectContaining({ code: 'metamodel.reference-field', field: 'editor' }));

    const dry = await migrateRelationsCommand({ root: repo, dryRun: true });
    expect(dry.needed).toBe(true);
    expect(dry.files).toEqual([]);
    expect(describePlan(dry.plan)).toContain('relation editor: Article → Author');
    expect(describePlan(dry.plan)).toContain('entry home/blog/post-2: author → home/authors/jane; editor → home/authors/jane');

    const done = await migrateRelationsCommand({ root: repo });
    expect(done.files).toContain('model/relations/editor.json');
    expect(readJson(join(repo, 'content/home/blog/post-2/meta.json')).relations).toEqual({ author: ['home/authors/jane'], editor: ['home/authors/jane'] });
    expect((await check(repo)).findings).toEqual([]);
    expect((await migrateRelationsCommand({ root: repo })).needed).toBe(false);
  });
});

describe('foligraph assets gc', () => {
  const key = (c: string) => c.repeat(64) + '.jpg';

  it('deletes an orphaned asset past the grace period and keeps referenced or fresh ones', async () => {
    const assets = join(dir, 'assets');
    mkdirSync(assets);
    const old = new Date('2026-01-01T00:00:00Z');
    for (const k of [key('a'), key('b'), key('c')]) {
      writeFileSync(join(assets, k), 'x');
      utimesSync(join(assets, k), old, old);
    }
    // "b" is referenced only on a change branch; "c" was uploaded a moment ago.
    sh(['checkout', '-q', '-b', 'change/rebrand']);
    writeJson('content/home/meta.json', { type: 'Page', fields: { title: 'Acme', image: key('b') } });
    commitAll('logo');
    sh(['checkout', '-q', 'main']);
    const now = new Date('2026-01-10T00:00:00Z');
    utimesSync(join(assets, key('c')), new Date('2026-01-09T00:00:00Z'), new Date('2026-01-09T00:00:00Z'));

    const r = await collectAssets({ root: repo, store: new FolderStore(assets), now, graceDays: 7 });
    expect(r.deleted).toEqual([key('a')]);
    expect(r.keptFresh).toBe(1);
  });
});
