/** What an entry holds because its base holds it: the pages of a site that is based on another. */
import { describe, expect, it } from 'vitest';
import {
  affectedViews,
  effectiveGraph,
  laidOut,
  makeOwn,
  MemoryFileSystem,
  moveEntry,
  planPublication,
  readRepository,
  resolveView,
  standsIn,
  validateRepository,
  type Repository,
  type ViewNode,
} from '../src/index.js';

type Files = Record<string, any>;
const title = { name: 'title', type: 'text', required: true, role: 'title' };

/** Site A holds Home, with a note in it, News and a pattern; site B is based on it and says nothing else. */
async function sites(change: (files: Files) => void = () => {}) {
  const files: Files = {
    'foligraph.config.json': {},
    'model/types/Site.json': { name: 'Site', fields: [title] },
    'model/types/Page.json': { name: 'Page', fields: [title, { name: 'text', type: 'text' }] },
    'model/types/Note.json': { name: 'Note', fields: [title] },
    'model/relations/holds.json': { name: 'holds', kind: 'containment', many: true, allow: [{ from: ['Site'], to: ['Page'] }, { from: ['Page'], to: ['Note'] }] },
    'model/relations/start.json': { name: 'start', allow: [{ from: ['Site'], to: ['Page'] }] },
    'model/relations/see.json': { name: 'see', many: true, allow: [{ from: ['Page'], to: ['Page'] }] },
    'content/a/meta.json': { type: 'Site', fields: { title: 'A' }, relations: { start: ['a/home'] } },
    'content/a/home/meta.json': { type: 'Page', order: 1, fields: { title: 'Home', text: 'Welcome' }, relations: { see: ['a/news'] } },
    'content/a/home/note/meta.json': { type: 'Note', fields: { title: 'Note' } },
    'content/a/news/meta.json': { type: 'Page', order: 2, basedOn: 'a/plain', fields: { title: 'News' } },
    'content/a/plain/meta.json': { type: 'Page', order: 3, abstract: true, fields: { title: 'Plain', text: 'Pattern' } },
    'content/b/meta.json': { type: 'Site', basedOn: 'a', fields: { title: 'B' } },
    'views/pages.json': { name: 'pages', root: { type: 'Page' }, follow: [{ relation: 'see' }] },
    'views/sites.json': { name: 'sites', root: { type: 'Site' }, follow: [{ relation: 'start' }] },
  };
  change(files);
  for (const f of Object.keys(files)) if (f.startsWith('content/')) files[f.replace('meta.json', 'index.md')] ??= '';
  const fs = new MemoryFileSystem(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])));
  return { fs, repo: await readRepository(fs) };
}
const whole = (r: Repository) => effectiveGraph(r.graph, r.metamodel);
const errors = (r: Repository) => validateRepository(r).filter((f) => f.severity === 'error').map((f) => `${f.code} ${f.entry ?? f.view}`);
const paths = (r: Repository, view: string) => (resolveView(r.views[view]!, r.graph, r.metamodel).document as ViewNode[]).map((n) => n.path).sort();

describe('what a base holds', () => {
  it('is held by the one based on it too, without files, and without the prototypes', async () => {
    const { repo } = await sites();
    const g = whole(repo);
    expect(g.get('b')!.children).toEqual(['b/home', 'b/news']);
    expect(g.get('b')!.taken!.children).toEqual({ 'b/home': 'a', 'b/news': 'a' });
    expect(g.get('b/home')).toMatchObject({ basedOn: 'a/home', echo: true, fields: { title: 'Home', text: 'Welcome' }, children: ['b/home/note'] });
    expect(g.get('b/news')!.fields).toEqual({ title: 'News', text: 'Pattern' });
    expect([...g.keys()].filter((p) => p.startsWith('b/'))).toEqual(['b/home', 'b/home/note', 'b/news']);
    // The files are as they were.
    expect([...repo.graph.keys()].some((p) => p.startsWith('b/'))).toBe(false);
    expect(errors(repo)).toEqual([]);
  });

  it('is linked within the one based on it, and not back to the base', async () => {
    const { repo } = await sites();
    const g = whole(repo);
    expect(g.get('b')!.relations.start).toEqual([{ to: 'b/home' }]);
    expect(g.get('b/home')!.relations.see).toEqual([{ to: 'b/news' }]);
    // Without its own, the link leads where the base has it.
    const { repo: hidden } = await sites((f) => (f['content/b/meta.json'].overrides = { holds: { hide: ['a/news'] } }));
    expect(whole(hidden).get('b')!.children).toEqual(['b/home']);
    expect(whole(hidden).get('b/home')!.relations.see).toEqual([{ to: 'a/news' }]);
    expect(errors(hidden)).toEqual([]);
  });

  it('gives way to an entry with a file that is based on it, whatever its folder, and stands before what is its own', async () => {
    const { repo } = await sites((f) => {
      f['content/b/about/meta.json'] = { type: 'Page', order: 1, fields: { title: 'About' } };
      f['content/b/latest/meta.json'] = { type: 'Page', order: 2, basedOn: 'a/news', fields: { text: 'Other' } };
    });
    const g = whole(repo);
    expect(g.get('b')!.children).toEqual(['b/home', 'b/latest', 'b/about']);
    expect(g.get('b/latest')!.fields).toEqual({ title: 'News', text: 'Other' });
    expect(g.get('b/home')!.relations.see).toEqual([{ to: 'b/latest' }]);
    expect(['b/home', 'b/latest', 'b/about', 'a/news'].map((p) => standsIn(g, repo.metamodel, p))).toEqual(['b', 'b', null, null]);
    expect(errors(repo)).toEqual([]);
  });

  it('goes on through several bases', async () => {
    const { repo } = await sites((f) => {
      f['content/b/home/meta.json'] = { type: 'Page', basedOn: 'a/home', fields: { text: 'B says' } };
      f['content/c/meta.json'] = { type: 'Site', basedOn: 'b', fields: { title: 'C' } };
    });
    const g = whole(repo);
    expect(g.get('c')!.children).toEqual(['c/home', 'c/news']);
    expect(g.get('c')!.taken!.children).toEqual({ 'c/home': 'b', 'c/news': 'a' });
    expect(g.get('c/home')!.fields).toEqual({ title: 'Home', text: 'B says' });
    expect(g.get('c/home')!.relations.see).toEqual([{ to: 'c/news' }]);
    expect(g.get('c/home/note')!.fields.title).toBe('Note');
    expect(errors(repo)).toEqual([]);
  });

  it('never goes on without an end, and leaves a graph without bases as it is', async () => {
    const { repo } = await sites((f) => {
      f['model/relations/holds.json'].allow.push({ from: ['Page'], to: ['Page'] });
      // A page that is based on the one it is in, and one based on a page that holds another like it.
      f['content/a/home/inner/meta.json'] = { type: 'Page', basedOn: 'a/home', fields: { title: 'Inner' } };
      f['content/a/one/meta.json'] = { type: 'Page', basedOn: 'a/two', fields: { title: 'One' } };
      f['content/a/two/meta.json'] = { type: 'Page', fields: { title: 'Two' } };
      f['content/a/two/deep/meta.json'] = { type: 'Page', basedOn: 'a/one', fields: { title: 'Deep' } };
    });
    expect(whole(repo).size).toBeLessThan(40);
    const { repo: plain } = await sites((f) => {
      delete f['content/b/meta.json'].basedOn;
      delete f['content/a/news/meta.json'].basedOn;
    });
    expect(laidOut(plain.graph, plain.metamodel)).toBe(plain.graph);
  });

  it('gets a file when something is to differ, with those it is in', async () => {
    const { fs, repo } = await sites();
    expect(await makeOwn(fs, repo.config, whole(repo), 'b/home/note')).toEqual(['content/b/home/meta.json', 'content/b/home/index.md', 'content/b/home/note/meta.json', 'content/b/home/note/index.md']);
    expect(JSON.parse(await fs.readText('content/b/home/meta.json'))).toEqual({ type: 'Page', basedOn: 'a/home', fields: {} });
    const next = await readRepository(fs);
    expect(whole(next).get('b/home')!.fields).toEqual({ title: 'Home', text: 'Welcome' });
    expect(await makeOwn(fs, repo.config, whole(next), 'b/home')).toEqual([]);
    expect(errors(next)).toEqual([]);
  });

  it('is followed by links when what it comes from is moved', async () => {
    const { fs, repo } = await sites((f) => {
      f['content/b/about/meta.json'] = { type: 'Page', fields: { title: 'About' }, relations: { see: ['b/news'] } };
      f['content/b/meta.json'].overrides = { holds: { hide: ['a/home'] } };
    });
    await moveEntry(fs, repo.config, repo.metamodel, repo.graph, 'a/news', 'a', { name: 'latest' });
    await moveEntry(fs, repo.config, repo.metamodel, (await readRepository(fs)).graph, 'a/home', 'a', { name: 'first' });
    const next = await readRepository(fs);
    expect(next.graph.get('b/about')!.relations.see).toEqual([{ to: 'b/latest' }]);
    expect(whole(next).get('b')!.children).toEqual(['b/latest', 'b/about']);
    expect(errors(next)).toEqual([]);
  });
});

describe('the pages of a site based on another, published', () => {
  it('are there like any other', async () => {
    const { repo } = await sites();
    expect(paths(repo, 'pages')).toEqual(['a/home', 'a/news', 'b/home', 'b/news']);
  });

  it('are built again when those they come from change, and the same as in a full build', async () => {
    const one = (f: Files) => (f['views/one.json'] = { name: 'one', root: { entry: 'b' }, follow: [{ relation: 'start', follow: [{ relation: 'see' }] }] });
    const { repo } = await sites(one);
    const first = await planPublication(repo, { branch: 'main', commit: 'a' });
    const previous = { pointer: first.pointer, deps: first.deps };
    const add = (f: Files) => (f['content/a/more/meta.json'] = { type: 'Page', fields: { title: 'More' } });
    const cases: [(f: Files) => void, { entries: string[]; added: string[] }][] = [
      [(f) => (f['content/a/home/meta.json'].fields.text = 'Changed'), { entries: ['a/home'], added: [] }],
      [(f) => void add(f), { entries: ['a/more'], added: ['a/more'] }],
      [(f) => (delete f['content/a/news/meta.json'], (f['content/a/home/meta.json'].relations = {})), { entries: ['a/news', 'a/home'], added: [] }],
      [(f) => (f['content/b/meta.json'].overrides = { holds: { hide: ['a/home'] } }), { entries: ['b'], added: [] }],
      [(f) => void (f['content/b/home/meta.json'] = { type: 'Page', basedOn: 'a/home', fields: { text: 'B' } }), { entries: ['b/home'], added: ['b/home'] }],
      [(f) => delete f['content/b/meta.json'].basedOn, { entries: ['b'], added: [] }],
      [(f) => void (f['content/b/latest/meta.json'] = { type: 'Page', basedOn: 'a/news', fields: { title: 'Latest' } }), { entries: ['b/latest'], added: ['b/latest'] }],
    ];
    for (const [change, what] of cases) {
      const { repo: next } = await sites((f) => (one(f), change(f)));
      const changes = { ...what, views: [], metamodel: false };
      const full = await planPublication(next, { branch: 'main', commit: 'b' });
      const again = await planPublication(next, { branch: 'main', commit: 'b' }, { previous, changes });
      expect(again.pointer.views).toEqual(full.pointer.views);
      expect([...affectedViews(next, previous, changes)]).toContain('pages');
    }
  });
});
