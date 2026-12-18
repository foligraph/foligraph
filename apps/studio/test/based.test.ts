/** An entry based on another, as it is made and changed in the Studio. */
import { describe, expect, it } from 'vitest';
import { basedOnIt, MemoryFileSystem, readRepository, validateRepository } from '@foligraph/core';
import { compare, differences } from '../lib/studio/compare';
import { backTo, bases, createEntry, deleteAll, deleteEntries, deletionOf, differing, link, locks, moveTo, onlyHere, placeLink, replaceWith, setBase, setBody, setEdgeProp, setField, setLock, setPrototype, unlink, type Draft } from '../lib/studio/edits';
import { StudioGraph } from '../lib/studio/graph';
import { Nesting } from '../lib/studio/nest';
import { netOf } from '../lib/studio/net';
import { attachable, chainOf, fromBase, inTheBase, placeOf, roots } from '../lib/studio/place';
import { START } from '../lib/studio/address';
import { walkOf } from '../lib/studio/views';

const title = { name: 'title', type: 'text', required: true, role: 'title' };

async function project(change: (files: Record<string, any>) => void = () => {}) {
  const files: Record<string, any> = {
    'foligraph.config.json': {},
    'model/types/Page.json': { name: 'Page', fields: [title, { name: 'intro', type: 'text' }, { name: 'theme', type: 'select', options: ['light', 'dark'], required: true }] },
    'model/types/Landing.json': { name: 'Landing', extends: 'Page', fields: [] },
    'model/types/Layout.json': { name: 'Layout', fields: [title] },
    'model/types/Section.json': { name: 'Section', fields: [title, { name: 'text', type: 'text' }] },
    'model/relations/layout.json': { name: 'layout', kind: 'composition', required: true, allow: [{ from: ['Page'], to: ['Layout'] }] },
    'model/relations/sections.json': { name: 'sections', kind: 'composition', many: true, props: [{ name: 'wide', type: 'boolean' }], allow: [{ from: ['Page'], to: ['Section'] }] },
    ...Object.fromEntries(['standard', 'wide'].map((n) => [`content/${n}/meta.json`, { type: 'Layout', fields: { title: n } }])),
    ...Object.fromEntries(['header', 'center', 'footer', 'hero'].map((n) => [`content/${n}/meta.json`, { type: 'Section', fields: { title: n, text: n } }])),
    'content/common/meta.json': { type: 'Page', abstract: true, fields: { title: 'Common', theme: 'dark', intro: 'Hello' }, relations: { layout: ['wide'], sections: ['header', 'center', 'footer'] } },
    'content/common/index.md': 'Words\n',
  };
  change(files);
  for (const f of Object.keys(files)) if (f.startsWith('content/')) files[f.replace('meta.json', 'index.md')] ??= '';
  const fs = new MemoryFileSystem(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)])));
  const read = async () => {
    const r = await readRepository(fs);
    const d: Draft = { fs, config: r.config, g: new StudioGraph(r.graph, r.metamodel), views: r.views };
    return { r, d, g: d.g, says: validateRepository(r).filter((f) => f.severity === 'error').map((f) => `${f.code} ${f.entry}`) };
  };
  const act = async <T>(run: (d: Draft) => Promise<T>): Promise<T> => run((await read()).d);
  const meta = async (path: string) => JSON.parse(await fs.readText(`content/${path}/meta.json`));
  return { fs, read, act, meta };
}
/** With a Main page based on Common. */
async function withMain(change?: (files: Record<string, any>) => void) {
  const p = await project(change);
  await p.act((d) => createEntry(d, { type: 'Page', title: 'Main', basedOn: 'common' }));
  const sections = async (path = 'main') => (await p.read()).g.to(path, 'sections');
  return { ...p, sections };
}

describe('a page based on another', () => {
  it('is made with its name alone, and has all the rest', async () => {
    const p = await withMain();
    expect(await p.meta('main')).toEqual({ type: 'Page', basedOn: 'common', fields: { title: 'Main' } });
    const { g, says } = await p.read();
    expect(says).toEqual([]);
    expect(g.entry('main')).toMatchObject({ body: 'Words\n', fields: { title: 'Main', theme: 'dark', intro: 'Hello' } });
    expect([g.base('main'), g.basedOn('common'), g.cameFrom('main', 'sections', 'header')]).toEqual(['common', ['main'], 'common']);
    expect(g.groups('main').find((x) => x.base)).toMatchObject({ label: 'Based on', ids: ['common'] });
    // A kind of page can be based on a page, a section cannot.
    expect(await p.act((d) => createEntry(d, { type: 'Landing', title: 'Spring', basedOn: 'main' }))).toBe('spring');
    await expect(p.act((d) => createEntry(d, { type: 'Section', title: 'No', basedOn: 'main' }))).rejects.toThrow('only the same');
    expect(bases((await p.read()).g, 'common')).toEqual([]);
  });

  it('keeps only what differs, whatever is done to it', async () => {
    const p = await withMain();
    await p.act((d) => link(d, 'main', 'sections', 'hero', 1));
    expect(await p.sections()).toEqual(['header', 'hero', 'center', 'footer']);
    await p.act((d) => placeLink(d, 'main', 'sections', 'hero', 2));
    expect(await p.sections()).toEqual(['header', 'center', 'hero', 'footer']);
    await p.act((d) => unlink(d, 'main', 'sections', 'footer'));
    await p.act((d) => setEdgeProp(d, 'main', 'sections', 'header', 'wide', true));
    expect(await p.meta('main')).toMatchObject({ relations: { sections: [{ to: 'header', wide: true }, 'hero'] }, overrides: { sections: { hide: ['footer'] } } });
    // Back to how the base has it, nothing of it is left in the file.
    await p.act((d) => link(d, 'main', 'sections', 'footer', 3));
    await p.act((d) => setEdgeProp(d, 'main', 'sections', 'header', 'wide', undefined));
    await p.act((d) => unlink(d, 'main', 'sections', 'hero'));
    expect(await p.meta('main')).toEqual({ type: 'Page', basedOn: 'common', fields: { title: 'Main' } });
    await expect(p.act((d) => placeLink(d, 'main', 'sections', 'footer', 0))).rejects.toThrow('order of the base');
  });

  it('takes the base back by emptying a field, and does not keep what the base says too', async () => {
    const p = await withMain();
    await p.act((d) => setField(d, 'main', 'intro', 'Mine'));
    expect((await p.read()).g.entry('main')!.fields.intro).toBe('Mine');
    await p.act((d) => setField(d, 'main', 'intro', 'Hello'));
    expect((await p.meta('main')).fields).toEqual({ title: 'Main' });
    await p.act((d) => setBody(d, 'main', 'My words'));
    await p.act((d) => backTo(d, 'main', { field: 'body' }));
    expect((await p.read()).g.entry('main')!.body).toBe('Words\n');
    await p.act((d) => link(d, 'main', 'layout', 'standard'));
    expect((await p.read()).g.to('main', 'layout')).toEqual(['standard']);
    await p.act((d) => backTo(d, 'main', { relation: 'layout', to: 'wide' }));
    expect((await p.read()).g.to('main', 'layout')).toEqual(['wide']);
  });

  it('changes the inside of a section for itself alone: one based on that section stands in its place', async () => {
    const p = await withMain();
    const made = await p.act((d) => onlyHere(d, 'main', 'sections', 'header'));
    expect(made).toBe('main-header');
    expect(await p.meta(made)).toEqual({ type: 'Section', basedOn: 'header', fields: { title: 'header' } });
    expect(await p.sections()).toEqual([made, 'center', 'footer']);
    expect(await p.sections('common')).toEqual(['header', 'center', 'footer']);
    await p.act((d) => setField(d, made, 'text', 'Only here'));
    const { g, says } = await p.read();
    expect([g.entry(made)!.fields.text, g.entry('header')!.fields.text, says]).toEqual(['Only here', 'header', []]);
    await p.act((d) => replaceWith(d, 'main', 'sections', 'center', 'hero'));
    expect(await p.sections()).toEqual([made, 'hero', 'footer']);
    await p.act((d) => backTo(d, 'main', { relation: 'sections', to: 'header' }));
    expect(await p.sections()).toEqual(['header', 'hero', 'footer']);
  });

  it('gets a new section of the base at once, and can hide it', async () => {
    const p = await withMain();
    await p.act((d) => createEntry(d, { type: 'Section', title: 'News', from: { path: 'common', relation: 'sections' } }));
    expect(await p.sections()).toEqual(['header', 'center', 'footer', 'news']);
    await p.act((d) => unlink(d, 'main', 'sections', 'news'));
    expect([await p.sections(), await p.sections('common')]).toEqual([['header', 'center', 'footer'], ['header', 'center', 'footer', 'news']]);
  });

  it('shows what was hidden again where the base has it, when it is attached once more', async () => {
    const p = await withMain();
    await p.act((d) => unlink(d, 'main', 'sections', 'header'));
    expect(await p.sections()).toEqual(['center', 'footer']);
    await p.act((d) => link(d, 'main', 'sections', 'header'));
    expect(await p.meta('main')).toEqual({ type: 'Page', basedOn: 'common', fields: { title: 'Main' } });
    // One that has its own in place of it is not offered: it is brought back there.
    await p.act((d) => onlyHere(d, 'main', 'sections', 'center'));
    const { g } = await p.read();
    expect(attachable(g, 'main', g.groups('main').find((x) => x.relation === 'sections')!).map((x) => x.path)).toEqual(['hero']);
  });

  it('follows its base when that is moved, and stops it from being deleted', async () => {
    const p = await withMain();
    await p.act((d) => moveTo(d, 'common', '', 'shared'));
    expect(await p.meta('main')).toEqual({ type: 'Page', basedOn: 'shared', fields: { title: 'Main' } });
    await expect(p.act((d) => deleteEntries(d, 'shared'))).rejects.toThrow('Main is based on it');
    await p.act((d) => unlink(d, 'main', 'sections', 'footer'));
    await p.act((d) => deleteEntries(d, 'footer'));
    expect(await p.meta('main')).toEqual({ type: 'Page', basedOn: 'shared', fields: { title: 'Main' } });
    expect((await p.read()).says).toEqual([]);
  });

  it('can be based on something later, or on nothing: then it keeps what it has', async () => {
    const p = await project((f) => (f['content/main/meta.json'] = { type: 'Page', fields: { title: 'Main', theme: 'dark', intro: 'Mine' }, relations: { layout: ['wide'], sections: ['hero', 'header'] } }));
    await p.act((d) => setBase(d, 'main', 'common'));
    expect(await p.meta('main')).toEqual({ type: 'Page', basedOn: 'common', fields: { title: 'Main', intro: 'Mine' }, relations: { sections: ['hero'] } });
    const before = (await p.read()).g.entry('main')!;
    await expect(p.act((d) => setBase(d, 'common', 'main'))).rejects.toThrow('cannot be based');
    await p.act((d) => setBase(d, 'main', null));
    const { g } = await p.read();
    expect(g.base('main')).toBeNull();
    expect({ ...g.entry('main')!, taken: 0, reads: 0, basedOn: 0 }).toEqual({ ...before, taken: 0, reads: 0, basedOn: 0 });
  });
});

describe('what a base locks', () => {
  it('cannot be changed, hidden or replaced in what is based on it', async () => {
    const p = await withMain();
    for (const what of [{ field: 'theme' }, { field: 'body' }, { relation: 'sections', to: 'footer' }, { relation: 'layout', to: 'wide' }]) await p.act((d) => setLock(d, 'common', what, true));
    expect((await p.meta('common')).locked).toEqual({ fields: ['theme', 'body'], relations: { layout: ['wide'], sections: ['footer'] } });
    for (const run of [
      (d: Draft) => setField(d, 'main', 'theme', 'light'),
      (d: Draft) => setBody(d, 'main', 'Other'),
      (d: Draft) => unlink(d, 'main', 'sections', 'footer'),
      (d: Draft) => onlyHere(d, 'main', 'sections', 'footer'),
      (d: Draft) => link(d, 'main', 'layout', 'standard'),
    ] as ((d: Draft) => Promise<unknown>)[]) await expect(p.act(run)).rejects.toThrow('Common locks');
    // The rest is as free as before.
    await p.act((d) => link(d, 'main', 'sections', 'hero', 2));
    expect(await p.sections()).toEqual(['header', 'center', 'hero', 'footer']);
    await p.act((d) => setLock(d, 'common', { field: 'theme' }, false));
    await p.act((d) => setField(d, 'main', 'theme', 'light'));
    expect((await p.read()).says).toEqual([]);
  });

  it('asks first where it was changed already', async () => {
    const p = await withMain();
    const what = { relation: 'sections', to: 'footer' };
    const made = await p.act((d) => onlyHere(d, 'main', 'sections', 'footer'));
    expect(differing((await p.read()).g, 'common', what)).toEqual(['main']);
    await expect(p.act((d) => setLock(d, 'common', what, true))).rejects.toThrow('Main has its own');
    expect(await p.sections()).toEqual(['header', 'center', made]);
    await p.act((d) => setLock(d, 'common', what, true, true));
    const { g, says } = await p.read();
    expect([g.to('main', 'sections'), locks(g, 'common', what), says]).toEqual([['header', 'center', 'footer'], true, []]);
  });
});

describe('where a base shows', () => {
  it('is in no view when it is only a base, and is in one again when it is more', async () => {
    const p = await withMain();
    const view = { name: 'pages', root: { type: 'Page' }, follow: [{ relation: 'sections' }] };
    expect(walkOf(view, (await p.read()).g).start.kept).toEqual(['main']);
    await p.act((d) => setPrototype(d, 'common', false));
    expect(walkOf(view, (await p.read()).g).start.kept).toEqual(['common', 'main']);
  });

  it('is a line of the graph, and what comes from it is tied to it alone', async () => {
    const p = await withMain();
    await p.act((d) => link(d, 'main', 'sections', 'hero'));
    const { g } = await p.read();
    const net = netOf(g, 'all:', g.all());
    expect(net.lines.filter((l) => l.from === 'main').map((l) => [l.to, l.base ?? false])).toEqual([['hero', false], ['common', true]]);
    expect(net.holder.get('header')).toBe('common');
    // Without its base in the picture, they are its own there.
    expect(netOf(g, 'main', ['main', 'header', 'center', 'footer', 'hero']).holder.get('header')).toBe('main');
  });

  it('is what a change names: the entry whose file changed, not those based on it', async () => {
    const p = await withMain();
    const before = (await p.read()).r;
    await p.act((d) => setField(d, 'common', 'intro', 'New words'));
    expect([...compare(before, (await p.read()).r).signs]).toEqual([['common', 'changed']]);
    await p.act((d) => setLock(d, 'common', { field: 'intro' }, true));
    await p.act((d) => setBase(d, 'main', null));
    const c = compare(before, (await p.read()).r);
    expect(differences(c, 'main').fields.map((f) => [f.label, f.was, f.is])).toContainEqual(['Based on', 'Common', undefined]);
    expect(differences(c, 'common').fields.map((f) => [f.label, f.is])).toContainEqual(['Locked', 'Intro']);
  });
});

describe('a prototype of what lives only in an owner', () => {
  /** Pages live in a site only, as in the project to practise in. */
  const inSites = (files: Record<string, any>) => {
    files['model/types/Site.json'] = { name: 'Site', fields: [title] };
    files['model/relations/holds.json'] = { name: 'holds', kind: 'containment', many: true, allow: [{ from: ['Site'], to: ['Page'] }] };
    for (const n of ['a', 'b']) files[`content/${n}/meta.json`] = { type: 'Site', fields: { title: n } };
    files['content/a/common/meta.json'] = files['content/common/meta.json'];
    files['content/a/main/meta.json'] = { type: 'Page', basedOn: 'a/common', fields: { title: 'Main' } };
    delete files['content/common/meta.json'];
    delete files['content/common/index.md'];
  };
  const lists = (g: StudioGraph) => Object.fromEntries(roots(g).map((x) => [x.label ?? x.key, x.ids]));

  it('is taken out of its site, and what is based on it stays there', async () => {
    const p = await project(inSites);
    // One that is in a site is listed there, until it is taken out.
    expect(lists((await p.read()).g).Prototypes).toBeUndefined();
    expect(await p.act((d) => setPrototype(d, 'a/common', true))).toBe('common');
    const { g, says } = await p.read();
    expect(says).toEqual([]);
    expect([g.entry('a')!.children, g.base('a/main'), g.to('a/main', 'sections')]).toEqual([['a/main'], 'common', ['header', 'center', 'footer']]);
    expect(lists(g)).toMatchObject({ Sites: ['a', 'b'], Prototypes: ['common'] });
    expect([chainOf(g, 'common'), placeOf(g, 'common').path]).toEqual([['common'], ['common']]);
    // Nested, it stands beside the sites, not on a shelf of pages.
    expect(new Nesting(g, { level: 'content', group: null, ids: null, view: null }).way(['common']).map((n) => n.id)).toEqual(['common']);
    // What both have is looked for in the site.
    expect(chainOf(g, 'header')).toEqual(['a', 'a/main', 'header']);
  });

  it('goes into a site again when it is one no more', async () => {
    const p = await project(inSites);
    await p.act((d) => setPrototype(d, 'a/common', true));
    await expect(p.act((d) => setPrototype(d, 'common', false))).rejects.toThrow('lives only in one');
    expect(await p.act((d) => setPrototype(d, 'common', false, 'b'))).toBe('b/common');
    expect(await p.meta('b/common')).not.toHaveProperty('abstract');
    expect((await p.meta('a/main')).basedOn).toBe('b/common');
    expect((await p.read()).says).toEqual([]);
  });

  it('can be made as one, and a page based on it in any site', async () => {
    const p = await project(inSites);
    expect(await p.act((d) => createEntry(d, { type: 'Page', title: 'Plain', prototype: true }))).toBe('plain');
    expect(await p.act((d) => createEntry(d, { type: 'Page', title: 'News', basedOn: 'plain', parent: 'b' }))).toBe('b/news');
    expect((await p.read()).says).toEqual([]);
    // An ordinary page on its own is still an error.
    await p.act((d) => createEntry(d, { type: 'Page', title: 'Lost', parent: '' }));
    expect((await p.read()).says).toEqual(['content.no-owner lost']);
  });
});

describe('a site based on another', () => {
  /** Site A holds Home, News and a pattern; B is based on it. */
  const twoSites = (files: Record<string, any>) => {
    files['model/types/Site.json'] = { name: 'Site', fields: [title] };
    files['model/relations/holds.json'] = { name: 'holds', kind: 'containment', many: true, allow: [{ from: ['Site'], to: ['Page'] }] };
    files['content/a/meta.json'] = { type: 'Site', fields: { title: 'A' } };
    files['content/a/pattern/meta.json'] = { type: 'Page', abstract: true, fields: { title: 'Pattern', theme: 'light' }, relations: { layout: ['wide'], sections: ['header', 'footer'] } };
    files['content/a/home/meta.json'] = { type: 'Page', order: 1, basedOn: 'a/pattern', fields: { title: 'Home' } };
    files['content/a/news/meta.json'] = { type: 'Page', order: 2, basedOn: 'a/pattern', fields: { title: 'News' } };
    files['content/b/meta.json'] = { type: 'Site', basedOn: 'a', fields: { title: 'B' } };
    delete files['content/common/meta.json'];
    delete files['content/common/index.md'];
  };
  const start = async () => {
    const p = await project(twoSites);
    const pages = async (site = 'b') => (await p.read()).g.entry(site)!.children;
    const files = async () => (await p.read()).r.graph;
    return { ...p, pages, files };
  };

  it('has the pages of that one at once, but not its prototypes, and no files for them', async () => {
    const p = await start();
    const { g, says } = await p.read();
    expect(says).toEqual([]);
    expect(g.entry('b')!.children).toEqual(['b/home', 'b/news']);
    // It does not offer to take them away from there.
    expect(attachable(g, 'b', g.groups('b').find((x) => x.way === 'kids')!).map((x) => x.path)).toEqual(['a/pattern']);
    expect([g.name('b/home'), g.to('b/home', 'sections'), g.cameFrom('b', null, 'b/home'), g.echo('b/home'), g.standsIn('b/home')]).toEqual(['Home', ['header', 'footer'], 'a', true, 'b']);
    expect((await p.files()).has('b/home')).toBe(false);
    await p.act((d) => createEntry(d, { type: 'Page', title: 'Jobs', parent: 'a', basedOn: 'a/pattern' }));
    expect(await p.pages()).toEqual(['b/home', 'b/news', 'b/jobs']);
  });

  it('keeps only what is changed in its page, and the rest still comes from the other', async () => {
    const p = await start();
    await p.act((d) => setField(d, 'b/home', 'intro', 'Only B'));
    expect(await p.meta('b/home')).toEqual({ type: 'Page', basedOn: 'a/home', fields: { intro: 'Only B' } });
    await p.act((d) => setField(d, 'a/home', 'title', 'Start'));
    await p.act((d) => unlink(d, 'b/news', 'sections', 'footer'));
    await p.act((d) => setBody(d, 'b/news', 'Words of B'));
    const { g, says } = await p.read();
    expect(g.entry('b/home')!.fields).toMatchObject({ title: 'Start', intro: 'Only B', theme: 'light' });
    expect([g.entry('a/home')!.fields.intro, g.to('b/news', 'sections'), g.to('a/news', 'sections'), g.entry('b/news')!.body]).toEqual([undefined, ['header'], ['header', 'footer'], 'Words of B\n']);
    expect([g.echo('b/home'), g.standsIn('b/home'), says]).toEqual([false, 'b', []]);
    // Called otherwise there, and back.
    await p.act((d) => setField(d, 'b/home', 'title', 'Hello'));
    expect((await p.read()).g.name('b/home')).toBe('Hello');
    await p.act((d) => setField(d, 'b/home', 'title', undefined));
    expect((await p.read()).g.name('b/home')).toBe('Start');
  });

  it('can hide a page, and show it again', async () => {
    const p = await start();
    await p.act((d) => deleteEntries(d, 'b/news'));
    expect((await p.meta('b')).overrides).toEqual({ holds: { hide: ['a/news'] } });
    expect([await p.pages(), await p.pages('a')]).toEqual([['b/home'], ['a/home', 'a/news', 'a/pattern']]);
    expect((await p.read()).g.given('b', 'holds')).toEqual(['a/home', 'a/news']);
    await p.act((d) => backTo(d, 'b', { relation: 'holds', to: 'a/news' }));
    expect([await p.pages(), await p.meta('b')]).toEqual([['b/home', 'b/news'], { type: 'Site', basedOn: 'a', fields: { title: 'B' } }]);
    // One that was changed there is hidden too, and does not come back by itself.
    await p.act((d) => setField(d, 'b/home', 'intro', 'Only B'));
    await p.act((d) => deleteEntries(d, 'b/home'));
    expect([await p.pages(), (await p.files()).has('b/home')]).toEqual([['b/news'], false]);
    expect((await p.read()).says).toEqual([]);
  });

  it('drops what differs in a page, and it is as in the other again', async () => {
    const p = await start();
    await p.act((d) => setField(d, 'b/home', 'intro', 'Only B'));
    await p.act((d) => moveTo(d, 'b/home', 'b', 'welcome'));
    expect(await p.pages()).toEqual(['b/welcome', 'b/news']);
    await p.act((d) => backTo(d, 'b', { relation: 'holds', to: 'a/home' }));
    const { g, says } = await p.read();
    expect([g.entry('b')!.children, g.echo('b/home'), g.entry('b/home')!.fields.intro, says]).toEqual([['b/home', 'b/news'], true, undefined, []]);
  });

  it('may have pages of its own, after those', async () => {
    const p = await start();
    expect(await p.act((d) => createEntry(d, { type: 'Page', title: 'About', parent: 'b', basedOn: 'a/pattern' }))).toBe('b/about');
    // Based on a prototype of the other, it stands in place of nothing there.
    expect((await p.read()).g.standsIn('b/about')).toBeNull();
    expect(await p.pages()).toEqual(['b/home', 'b/news', 'b/about']);
    expect(await p.pages('a')).toEqual(['a/home', 'a/news', 'a/pattern']);
    await p.act((d) => deleteEntries(d, 'b/about'));
    expect(await p.meta('b')).toEqual({ type: 'Site', basedOn: 'a', fields: { title: 'B' } });
  });

  it('loses a page with the other, unless it has changed it: then that one says so', async () => {
    const p = await start();
    await p.act((d) => deleteEntries(d, 'a/news'));
    expect(await p.pages()).toEqual(['b/home']);
    await p.act((d) => setField(d, 'b/home', 'intro', 'Only B'));
    await expect(p.act((d) => deleteEntries(d, 'a/home'))).rejects.toThrow('is based on it');
  });

  it('keeps all it has when it is based on nothing, for a page too', async () => {
    const p = await start();
    await p.act((d) => setBase(d, 'b/home', null));
    const { g, says } = await p.read();
    expect(g.entry('b')!.children).toEqual(['b/news', 'b/home']);
    expect(g.entry('b/home')).toMatchObject({ fields: { title: 'Home', theme: 'light' } });
    expect([g.base('b/home'), g.to('b/home', 'sections'), says]).toEqual([null, ['header', 'footer'], []]);
  });

  it('is drawn with its pages, and a change shows what was changed, not what came along', async () => {
    const p = await start();
    const before = await p.read();
    expect(new Nesting(before.g, { level: 'content', group: null, ids: null, view: null }).way(['b', 'b/home']).map((n) => n.id)).toEqual(['b', 'b/home']);
    await p.act((d) => setField(d, 'a/home', 'intro', 'New words'));
    const after = await p.read();
    const c = compare(before.r, after.r);
    expect([c.signs.get('a/home'), c.signs.get('b/home')]).toEqual(['changed', undefined]);
  });
});

describe('a change of what a document has from its base', () => {
  const at = (path: string[], on: string | null = null) => ({ ...START, path, on });

  it('is told apart from one of its own: a part the page shares with its prototype is the one of the prototype', async () => {
    const p = await withMain();
    const { g } = await p.read();
    expect(fromBase(g, at(['main'], 'header'), 'header')).toEqual({ owner: 'main', source: 'common', steps: [{ owner: 'main', relation: 'sections', part: 'header' }] });
    // Drawn in both, it is what it is where it was chosen.
    const site = await project((files) => {
      files['model/types/Site.json'] = { name: 'Site', fields: [title] };
      files['model/relations/holds.json'] = { name: 'holds', kind: 'containment', many: true, allow: [{ from: ['Site'], to: ['Page'] }] };
      files['content/s/meta.json'] = { type: 'Site', fields: { title: 'S' } };
      files['content/s/common/meta.json'] = files['content/common/meta.json'];
      files['content/s/main/meta.json'] = { type: 'Page', basedOn: 's/common', fields: { title: 'Main' } };
      delete files['content/common/meta.json'];
      delete files['content/common/index.md'];
    });
    const both = (await site.read()).g;
    expect(fromBase(both, at(['s'], 'header'), 'header', ['s', 's/main', 'header'])).toMatchObject({ owner: 's/main', source: 's/common' });
    expect(fromBase(both, at(['s'], 'header'), 'header', ['s', 's/common', 'header'])).toBeNull();
    // In the prototype itself, on its shelf, and the page itself: its own.
    expect([fromBase(g, at(['common'], 'header'), 'header'), fromBase(g, at(['header']), 'header'), fromBase(g, at(['main']), 'main')]).toEqual([null, null, null]);
  });

  it('is made only in the page by a version of its own, and the prototype stays as it was', async () => {
    const p = await withMain();
    const from = fromBase((await p.read()).g, at(['main'], 'header'), 'header')!;
    const made = await p.act((d) => onlyHere(d, from.owner, from.steps[0]!.relation!, 'header'));
    await p.act((d) => setField(d, made, 'text', 'Only on Main'));
    const { g, says } = await p.read();
    expect(says).toEqual([]);
    expect([g.entry('header')!.fields.text, g.entry(made)!.fields.text, g.to('main', 'sections')[0], g.to('common', 'sections')[0]]).toEqual(['header', 'Only on Main', made, 'header']);
    // What it is now is its own: nothing more is asked.
    expect(fromBase(g, at(['main'], made), made)).toBeNull();
  });

  it('is the page of the other site, for one that a site holds because its base does, and what is in it', async () => {
    const p = await project((files) => {
      files['model/types/Site.json'] = { name: 'Site', fields: [title] };
      files['model/relations/holds.json'] = { name: 'holds', kind: 'containment', many: true, allow: [{ from: ['Site'], to: ['Page'] }] };
      files['content/a/meta.json'] = { type: 'Site', fields: { title: 'A' } };
      files['content/a/home/meta.json'] = { type: 'Page', fields: { title: 'Home', theme: 'light' }, relations: { layout: ['wide'], sections: ['header', 'footer'] } };
      files['content/b/meta.json'] = { type: 'Site', basedOn: 'a', fields: { title: 'B' } };
      delete files['content/common/meta.json'];
      delete files['content/common/index.md'];
    });
    const { g } = await p.read();
    expect(fromBase(g, at(['b', 'b/home']), 'b/home')).toEqual({ owner: 'b', source: 'a', steps: [{ owner: 'b', relation: null, part: 'b/home' }] });
    expect(inTheBase(g, 'b/home')).toBe('a/home');
    expect(fromBase(g, at(['b', 'b/home'], 'footer'), 'footer')).toEqual({
      owner: 'b',
      source: 'a',
      steps: [
        { owner: 'b', relation: null, part: 'b/home' },
        { owner: 'b/home', relation: 'sections', part: 'footer' },
      ],
    });
  });
});

describe('a deletion', () => {
  it('says first what it does: what goes with it, where it is taken out, and what was based on it', async () => {
    const p = await withMain();
    const { g } = await p.read();
    expect(deletionOf(g, ['header'])).toEqual({ along: [], unlinked: ['common'], unbased: [] });
    expect(deletionOf(g, ['common'])).toEqual({ along: [], unlinked: [], unbased: ['main'] });
  });

  it('deletes a prototype that pages are based on: they keep all they had from it', async () => {
    const p = await withMain();
    const before = (await p.read()).g.entry('main')!;
    await p.act((d) => deleteAll(d, ['common']));
    const { g, says } = await p.read();
    expect(says).toEqual([]);
    expect(g.entries.has('common')).toBe(false);
    expect([g.base('main'), g.entry('main')!.fields, g.to('main', 'sections'), g.entry('main')!.body]).toEqual([null, before.fields, before.relations.sections!.map((x) => x.to), before.body]);
  });
});

describe('what is based on an entry', () => {
  it('is what core finds by walking every entry, deep too, read from an index the graph makes once', async () => {
    const p = await withMain();
    await p.act((d) => createEntry(d, { type: 'Landing', title: 'Spring', basedOn: 'main' }));
    await p.act((d) => createEntry(d, { type: 'Page', title: 'Other', basedOn: 'common' }));
    const { g } = await p.read();
    for (const path of ['common', 'main', 'spring', 'other', 'header']) {
      expect(g.basedOn(path), path).toEqual(basedOnIt(g.laid, path));
      expect(g.basedOn(path, true), path).toEqual(basedOnIt(g.laid, path, true));
    }
    expect(g.basedOn('common', true)).toEqual(['main', 'other', 'spring']);
  });
});
