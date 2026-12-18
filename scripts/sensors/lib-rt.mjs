/**
 * Shared by the rt-* sensors (not a sensor itself): the fixtures, git-initialised copies of them,
 * the 10,000-entry repository of the publish benchmark, and the built packages (packages/<name>/dist).
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './lib.mjs';

export const FIXTURES = readdirSync(resolve(ROOT, 'fixtures'), { withFileTypes: true })
  .filter((d) => d.isDirectory() && existsSync(resolve(ROOT, 'fixtures', d.name, 'foligraph.config.json')))
  .map((d) => d.name)
  .sort();

export const fixtureDir = (name) => resolve(ROOT, 'fixtures', name);

/** The built packages; builds them first when a dist is missing. */
export async function dist(pkg, file = 'index.js') {
  const path = resolve(ROOT, 'packages', pkg, 'dist', file);
  if (!existsSync(path)) execFileSync('pnpm', ['-r', '--filter', './packages/*', 'build'], { cwd: ROOT, stdio: 'ignore' });
  return import(pathToFileURL(path).href);
}

export const CLI_BIN = resolve(ROOT, 'packages/cli/dist/bin.js');

export function tempDir(prefix) {
  return mkdtempSync(join(tmpdir(), `foligraph-${prefix}-`));
}

export const removeDir = (dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });

export function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

/** A git repository on main holding `files` (or a copy of a folder) in one commit. */
export function gitRepo(dir, from) {
  if (from) cpSync(from, dir, { recursive: true });
  mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 'sensor@example.com');
  git(dir, 'config', 'user.name', 'Sensor');
  git(dir, 'config', 'commit.gpgsign', 'false');
  commitAll(dir, 'content');
  return dir;
}

export function commitAll(dir, message) {
  git(dir, 'add', '-A');
  git(dir, '-c', 'core.hooksPath=/dev/null', 'commit', '-q', '--allow-empty', '-m', message);
  return git(dir, 'rev-parse', 'HEAD');
}

/**
 * The repository of the publish benchmark (as packages/cli/scripts/bench.mjs, with authors as relation edges and the
 * containment "contains", the format since relation types): the acme metamodel,
 * 1 home + 1 authors page + 99 authors + 100 sections of 99 articles (10,101 entries) and 7 views.
 */
export const BENCH = { sections: 100, perSection: 99, authors: 99 };

export function benchRepo(repo) {
  const entry = (path, type, fields, body = '', relations) => {
    mkdirSync(join(repo, 'content', path), { recursive: true });
    writeFileSync(join(repo, 'content', path, 'meta.json'), JSON.stringify({ type, fields, ...(relations ? { relations } : {}) }, null, 2) + '\n');
    writeFileSync(join(repo, 'content', path, 'index.md'), body + '\n');
  };
  cpSync(resolve(ROOT, 'fixtures/acme-content/model'), join(repo, 'model'), { recursive: true });
  mkdirSync(join(repo, 'views'), { recursive: true });
  writeFileSync(join(repo, 'foligraph.config.json'), '{}\n');
  const view = (name, def) => writeFileSync(join(repo, `views/${name}.json`), JSON.stringify({ name, ...def }));
  view('home', { root: { entry: 'home' }, relations: ['contains'], depth: 1, fields: ['title'], fragments: [{ by: 'subtree' }] });
  view('blog', { root: { type: 'Article' }, relations: ['author'], depth: 0, fields: ['title', 'date'], variants: { list: { fields: ['title'], relations: [] } } });
  for (let s = 0; s < 5; s++) {
    view(`section-${s}`, { root: { entry: `home/section-${s}` }, relations: ['contains', 'author'], depth: 1, variants: { list: { fields: ['title'] } }, fragments: [{ by: 'depth' }] });
  }
  entry('home', 'Page', { title: 'Home' });
  entry('home/authors', 'Page', { title: 'Authors' });
  for (let a = 0; a < BENCH.authors; a++) entry(`home/authors/a-${a}`, 'Author', { name: `Author ${a}` });
  for (let s = 0; s < BENCH.sections; s++) {
    entry(`home/section-${s}`, 'Page', { title: `Section ${s}` });
    for (let i = 0; i < BENCH.perSection; i++) {
      entry(`home/section-${s}/post-${i}`, 'Article', { title: `Post ${s}.${i}`, date: '2026-01-01' }, `Body of post ${s}.${i}.`, { author: [`home/authors/a-${(s * 7 + i) % BENCH.authors}`] });
    }
  }
  return gitRepo(repo);
}

/**
 * A one-entry change of the benchmark, committed, in article home/section-42/post-7 (author a-4; no view of
 * sections 0-4 reads it): "title" fixes a typo in its title (the typical change), "author" gives it another
 * author (a-1, whom the section views embed as the author of their own articles).
 */
export function benchChange(repo, kind = 'title') {
  const file = join(repo, 'content/home/section-42/post-7/meta.json');
  const meta = JSON.parse(readFileSync(file, 'utf8'));
  if (kind === 'title') meta.fields.title = 'Typo fixed';
  else meta.relations.author = ['home/authors/a-1'];
  writeFileSync(file, JSON.stringify(meta, null, 2) + '\n');
  return commitAll(repo, `${kind} changed`);
}

/** Wraps a store: records the keys put and whether the store held each one already. */
export function recording(store) {
  const puts = [];
  return {
    puts,
    store: {
      url: store.url,
      get: (k) => store.get(k),
      has: (k) => store.has(k),
      list: (p) => store.list(p),
      delete: (k) => store.delete(k),
      put: async (k, b, o) => {
        puts.push({ key: k, held: await store.has(k), cacheControl: o?.cacheControl });
        return store.put(k, b, o);
      },
    },
  };
}

/** Every file under a folder, as paths relative to it. */
export function filesUnder(dir, rel = '') {
  const out = [];
  for (const d of readdirSync(join(dir, rel), { withFileTypes: true })) {
    const p = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) out.push(...filesUnder(dir, p));
    else out.push(p);
  }
  return out;
}

/** The Publication of a fixture as the core plans it (every view built), as files of a static server under "main/". */
export async function plannedFiles(name) {
  const core = await dist('core');
  const { NodeFileSystem } = await dist('core', 'node.js');
  const repo = await core.readRepository(new NodeFileSystem(fixtureDir(name)));
  const plan = await core.planPublication(repo, { branch: 'main', commit: `sensor-${name}` });
  const files = new Map([[`main/${core.POINTER_FILE}`, JSON.stringify(plan.pointer)]]);
  for (const [k, v] of plan.objects) files.set(`main/${k}`, v);
  return { files, pointer: plan.pointer, objects: plan.objects };
}

/** A static server over a map of files: answers GET (and HEAD) only, and logs every request with its method. */
export function staticServer(files, base = 'https://views.sensor/') {
  const log = [];
  const fetch = async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    log.push({ url, method });
    if (method !== 'GET' && method !== 'HEAD') return new Response('method not allowed', { status: 405 });
    const body = files.get(url.slice(base.length));
    return body === undefined ? new Response('not found', { status: 404 }) : new Response(method === 'HEAD' ? null : body, { status: 200, headers: { 'content-type': 'application/json' } });
  };
  return { fetch, log, baseUrl: base.replace(/\/$/, '') };
}

/** Every read the SDK offers over one Publication: each view's manifest, each variant, and each fragment by its kind. */
export function readsOf(pointer, manifests) {
  const reads = [];
  for (const [view, entry] of Object.entries(pointer.views)) {
    reads.push({ view, kind: 'manifest' });
    for (const variant of Object.keys(entry.variants)) reads.push({ view, kind: 'variant', variant });
    const m = manifests.get(view);
    const subtrees = m.fragments.filter((f) => f.kind === 'subtree').map((f) => f.at);
    const depths = m.fragments.filter((f) => f.kind === 'depth').map((f) => f.at);
    const groups = m.fragments.filter((f) => f.kind === 'fields').map((f) => f.at);
    for (const s of subtrees) reads.push({ view, kind: 'selective', selection: { subtrees: [s] }, fragments: 1 });
    if (subtrees.length > 1) reads.push({ view, kind: 'selective', selection: { subtrees }, fragments: subtrees.length });
    if (depths.length) reads.push({ view, kind: 'selective', selection: { depth: Math.max(...depths) }, fragments: depths.length });
    for (const g of groups) reads.push({ view, kind: 'selective', selection: { groups: [g] }, fragments: 2 }); // the structure + the group
  }
  return reads;
}
