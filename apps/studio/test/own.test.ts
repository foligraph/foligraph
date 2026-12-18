/** What an entry holds as its own, and what several share: the rules of the checks, and the edits that keep to them. */
import { describe, expect, it } from 'vitest';
import { canContain, livesInOwner, MemoryFileSystem, readRepository, validateRepository } from '@foligraph/core';
import { createEntry, deleteEntries, giveTo, link, share, sharers, takeOut, writeModel, type Draft } from '../lib/studio/edits';
import { chartOf, NOTHING_PUT } from '../lib/studio/chart';
import { attachable, levelOf } from '../lib/studio/place';
import { StudioGraph } from '../lib/studio/graph';
import { allowChild, CONTAINS as PARTS, countOf, countSign, forbidTarget, relate, setCount } from '../lib/studio/model';

const CONTAINS = { name: 'contains', label: 'Contains', kind: 'composition', many: true, allow: [{ from: ['Layout'], to: ['Config'] }] };
const HOLDS = { name: 'holds', label: 'Holds', kind: 'containment', many: true, allow: [{ from: ['Layout'], to: ['Config'] }] };
const contains = PARTS;

/** `entries`: path → what it contains. Its type is that of its name: site, page, layout, config. */
async function project(relations: { name: string; [key: string]: unknown }[], entries: Record<string, string[]>) {
  const files: Record<string, string> = { 'foligraph.config.json': '{}' };
  for (const name of ['Site', 'Page', 'Layout', 'Config']) files[`model/types/${name}.json`] = JSON.stringify({ name, fields: [{ name: 'title', type: 'text', required: true, role: 'title' }] });
  for (const r of relations) files[`model/relations/${r.name}.json`] = JSON.stringify(r);
  for (const [path, parts] of Object.entries(entries)) {
    const key = path.split('/').at(-1)!.replace(/-.*/, '');
    files[`content/${path}/index.md`] = '';
    files[`content/${path}/meta.json`] = JSON.stringify({ type: key[0]!.toUpperCase() + key.slice(1), fields: { title: path }, ...(parts.length ? { relations: { contains: parts } } : {}) });
  }
  const fs = new MemoryFileSystem(files);
  const read = async () => {
    const r = await readRepository(fs);
    const d: Draft = { fs, config: r.config, g: new StudioGraph(r.graph, r.metamodel), views: r.views };
    return { d, g: d.g, paths: [...r.graph.keys()].sort(), says: validateRepository(r).filter((f) => f.severity === 'error').map((f) => `${f.code} ${f.entry}`) };
  };
  return { fs, read };
}

describe('what belongs to one entry', () => {
  it('lives only there when nothing but Holds leads to its type', async () => {
    const p = await (await project([HOLDS], { 'layout-a': [], 'layout-a/config': [], 'config-b': [] })).read();
    expect(p.says).toEqual(['content.no-owner config-b']);
    expect(livesInOwner(p.g.mm, 'Config')).toBe(true);
    expect([null, 'Page', 'Layout'].map((t) => canContain(p.g.mm, t, 'Config'))).toEqual([false, false, true]);
    // With Contains beside it, it may stand on its own as well.
    expect((await (await project([HOLDS, CONTAINS], { 'layout-a': [], 'layout-a/config': [], 'config-b': [] })).read()).says).toEqual([]);
  });

  it('leaves a tree of one type, and folders that only file, as they were', async () => {
    const tree = { ...HOLDS, allow: [{ from: ['Page'], to: ['Page'] }] };
    expect((await (await project([tree], { page: [], 'page/page': [] })).read()).says).toEqual([]);
    const filed = { ...HOLDS, allow: [{ from: ['Site'], to: ['*'] }] };
    const p = await (await project([filed, CONTAINS], { site: [], 'site/config': [], 'layout-a': ['site/config'], 'layout-b': ['site/config'] })).read();
    expect(p.says).toEqual([]);
  });

  it('is no part of another entry', async () => {
    const at = await project([HOLDS, CONTAINS], { 'layout-a': [], 'layout-a/config': [], 'layout-b': ['layout-a/config'] });
    const p = await at.read();
    expect(p.says).toEqual(['content.owned-part layout-b']);
    await expect(link(p.d, 'layout-b', 'contains', 'layout-a/config')).rejects.toThrow('Take it out');
  });

  it('is shared by taking it out: both have it then, and one can go without the other', async () => {
    const at = await project([HOLDS, CONTAINS], { 'layout-a': [], 'layout-a/config': [], 'layout-b': [] });
    await share((await at.read()).d, 'layout-a/config', 'layout-b', 'contains');
    const p = await at.read();
    expect(p.paths).toEqual(['config', 'layout-a', 'layout-b']);
    expect(sharers(p.g, 'config').sort()).toEqual(['layout-a', 'layout-b']);
    await expect(giveTo(p.d, 'config', 'layout-a')).rejects.toThrow('also a part');
    await deleteEntries(p.d, 'layout-a');
    const left = await at.read();
    expect([left.paths, left.says]).toEqual([['config', 'layout-b'], []]);
    // The other way: it belongs to the one that is left.
    await giveTo(left.d, 'config', 'layout-b');
    const own = await at.read();
    expect([own.paths, own.says, sharers(own.g, 'layout-b/config')]).toEqual([['layout-b', 'layout-b/config'], [], []]);
  });
});

describe('where entries are put', () => {
  it('is not in the folder of one that would own what is shared', async () => {
    const at = await project([HOLDS, CONTAINS], { 'layout-a': [], 'layout-a/config': [], 'layout-b': [] });
    const made = await createEntry((await at.read()).d, { type: 'Config', title: 'Wide', from: { path: 'layout-b', relation: 'contains' } });
    expect(made).toBe('wide');
    expect((await at.read()).says).toEqual([]);
  });

  it('is not in another entry as long as the model says nothing of it', async () => {
    const at = await project([CONTAINS], { site: [], 'layout-a': [] });
    expect(await createEntry((await at.read()).d, { type: 'Config', title: 'Wide', from: { path: 'layout-a', relation: 'contains' } })).toBe('wide');
  });

  it('follows the model: the first Holds leaves nothing in a folder that may not have it', async () => {
    const at = await project([CONTAINS], { site: [], 'site/page': [], 'site/layout': ['site/config'], 'site/config': [] });
    const { d } = await at.read();
    await writeModel(d, allowChild(d.g.mm, 'Site', 'Page').mm);
    const p = await at.read();
    expect([p.paths, p.says]).toEqual([['config', 'layout', 'site', 'site/page'], []]);
    expect(p.g.to('layout', 'contains')).toEqual(['config']);
  });

  it('follows the model: without Contains, what one entry had goes into it, and what two had is left to the person', async () => {
    const at = await project([HOLDS, CONTAINS], { 'layout-a': ['config-a', 'config-both'], 'layout-b': ['config-both'], 'config-a': [], 'config-both': [] });
    const { d } = await at.read();
    await writeModel(d, forbidTarget(d.g.mm, 'contains', 'Layout', 'Config'));
    const p = await at.read();
    expect(p.paths).toEqual(['config-both', 'layout-a', 'layout-a/config-a', 'layout-b']);
    expect(p.says).toContain('content.no-owner config-both');
    expect(p.says.some((s) => s.includes('config-a'))).toBe(false);
  });

  it('follows the model: what others share does not become the own of the folder it was filed in', async () => {
    const at = await project([CONTAINS], { 'layout-a': ['layout-a/config'], 'layout-a/config': [], 'layout-b': ['layout-a/config'] });
    const { d } = await at.read();
    await writeModel(d, allowChild(d.g.mm, 'Layout', 'Config').mm);
    const p = await at.read();
    expect([p.paths, p.says]).toEqual([['config', 'layout-a', 'layout-b'], []]);
    expect(sharers(p.g, 'config').sort()).toEqual(['layout-a', 'layout-b']);
  });

  it('is put right by hand where it was wrong before', async () => {
    const at = await project([CONTAINS, { ...HOLDS, allow: [{ from: ['Site'], to: ['Page'] }] }], { site: [], 'site/layout': [] });
    const { d, says } = await at.read();
    expect(says).toEqual(['content.child-type site/layout']);
    expect(await takeOut(d, 'site/layout')).toBe('layout');
    expect((await at.read()).says).toEqual([]);
    expect(relate(d.g.mm, 'Page', 'Layout', contains).name).toBe('containsLayout');
  });
});

describe('how many', () => {
  const ONE = { many: false, required: true };
  const PAGE = { ...CONTAINS, label: 'Contains', inverse: 'partOf', inverseLabel: 'Part of', allow: [{ from: ['Page'], to: ['Config', 'Layout'] }] };

  it('is said of two types: where their relation joins others too, they get one of their own, and their links go along', async () => {
    const at = await project([PAGE], { page: ['config-a', 'layout-a', 'config-b', 'layout-b'], 'page-c': ['layout-a'], 'config-a': [], 'config-b': [], 'layout-a': [], 'layout-b': [] });
    await at.fs.writeText('views/all.json', JSON.stringify({ name: 'all', root: { type: 'Page' }, follow: [{ relation: 'contains', fields: ['title'] }] }));
    const { d } = await at.read();
    const { mm, name } = setCount(d.g.mm, 'contains', 'Page', 'Layout', ONE);
    expect(name).toBe('containsLayout');
    await writeModel(d, mm);
    const p = await at.read();
    expect(p.g.mm.relations.contains).toEqual({ ...PAGE, allow: [{ from: ['Page'], to: ['Config'] }] });
    expect(p.g.mm.relations.containsLayout).toEqual({ name, label: 'Contains', kind: 'composition', required: true, inverse: 'partOfPage', inverseLabel: 'Part of', allow: [{ from: ['Page'], to: ['Layout'] }] });
    expect([p.g.to('page', 'contains'), p.g.to('page', name), p.g.to('page-c', name)]).toEqual([['config-a', 'config-b'], ['layout-a', 'layout-b'], ['layout-a']]);
    // The second layout stays until the person takes it out: the checks name it.
    expect(p.says).toEqual(['content.relation-many page']);
    expect(p.d.views.all!.follow).toEqual([{ relation: 'contains', fields: ['title'] }, { relation: name, fields: ['title'] }]);
    expect(p.g.groups('page').filter((x) => x.way === 'out').map((x) => x.label).sort()).toEqual(['Contains config', 'Contains layout']);
    const how = chartOf(p.g, null, NOTHING_PUT).wires.map((w) => `${w.text} ${w.how}`).sort();
    expect(how).toEqual(['Contains 0..*', 'Contains 1']);
  });

  it('is said of the relation itself where it joins these two only', async () => {
    const { d } = await (await project([CONTAINS], {})).read();
    const out = setCount(d.g.mm, 'contains', 'Layout', 'Config', ONE);
    expect([out.name, Object.keys(out.mm.relations), countSign(countOf(out.mm, 'contains', 'Layout', 'Config'))]).toEqual(['contains', ['contains'], '1']);
    expect(out.mm.relations.contains!.allow).toEqual(CONTAINS.allow);
  });

  it('is kept when more is drawn from the same type', async () => {
    const { d } = await (await project([CONTAINS], {})).read();
    const one = setCount(d.g.mm, 'contains', 'Layout', 'Config', ONE).mm;
    const { mm, name } = relate(one, 'Layout', 'Page', contains);
    expect([name, countSign(countOf(mm, name, 'Layout', 'Page')), countSign(countOf(mm, 'contains', 'Layout', 'Config'))]).toEqual(['containsPage', '0..*', '1']);
  });

  it('is said for each pair of Holds, and a full entry gets no more', async () => {
    const at = await project([{ ...HOLDS, allow: [{ from: ['Site'], to: ['Page', 'Layout'] }] }], { site: [], 'site/layout-a': [], 'site/page-a': [], 'site-b': [], 'site-b/layout-b': [] });
    const { d } = await at.read();
    await writeModel(d, setCount(d.g.mm, 'holds', 'Site', 'Layout', { many: false, required: false }).mm);
    const p = await at.read();
    expect(p.g.mm.relations.holds!.allow).toEqual([{ from: ['Site'], to: ['Page'] }, { from: ['Site'], to: ['Layout'], many: false }]);
    expect(p.says).toEqual([]);
    const level = levelOf(p.g, { level: 'content', path: ['site'], on: 'site' } as never);
    expect(level.groups.flatMap((x) => x.can)).toEqual(['Page']);
    await expect(createEntry(p.d, { type: 'Layout', title: 'Wide', parent: 'site' })).rejects.toThrow('one only');
    await expect(giveTo(p.d, 'site-b/layout-b', 'site')).rejects.toThrow('one only');
    // Back to any number: nothing is left of it in the file.
    expect(setCount(p.g.mm, 'holds', 'Site', 'Layout', { many: true, required: false }).mm.relations.holds!.allow).toEqual([{ from: ['Site'], to: ['Page', 'Layout'] }]);
  });

  it('is checked where there are too many or none', async () => {
    const holds = { ...HOLDS, allow: [{ from: ['Site'], to: ['Layout'], many: false, required: true }] };
    const at = await project([holds], { site: [], 'site-b': [], 'site-b/layout-a': [], 'site-b/layout-b': [] });
    expect((await at.read()).says.sort()).toEqual(['content.relation-many site-b', 'content.required site']);
    const counted = { ...CONTAINS, allow: [{ from: ['Layout'], to: ['Config'], many: false }] };
    const pair = await project([counted], {});
    expect((await pair.read()).says).toEqual(['metamodel.pair-count undefined']);
  });
});

describe('what exists can be attached', () => {
  const PAGES = { ...CONTAINS, allow: [{ from: ['Page'], to: ['Layout'] }, { from: ['Layout'], to: ['Config'] }] };
  const offered = (g: StudioGraph, owner: string, key: string) => attachable(g, owner, g.groups(owner).find((x) => x.key === key)!).map((x) => [x.path, x.how, x.of]);

  it('by a link, also what another entry has, and not what is there already', async () => {
    const p = await (await project([PAGES], { page: ['layout-a'], 'page-b': ['layout-b'], 'layout-a': [], 'layout-b': [], 'layout-c': [] })).read();
    expect(offered(p.g, 'page', 'contains')).toEqual([['layout-b', 'link', null], ['layout-c', 'link', null]]);
  });

  it('by sharing what belongs to another', async () => {
    const p = await (await project([HOLDS, CONTAINS], { 'layout-a': [], 'layout-a/config': [], 'layout-b': [] })).read();
    expect(offered(p.g, 'layout-b', 'contains')).toEqual([['layout-a/config', 'share', 'layout-a']]);
    // Holds offers nothing of what can be linked: it would take it from the others.
    expect(attachable(p.g, 'layout-b', p.g.groups('layout-b').find((x) => x.way === 'kids')!)).toEqual([]);
  });

  it('by moving in what lives in one entry only', async () => {
    const at = await project([{ ...HOLDS, allow: [{ from: ['Site'], to: ['Page'] }] }], { site: [], 'site/page-a': [], 'site-b': [], 'site-b/page-b': [] });
    const p = await at.read();
    const kids = p.g.groups('site').find((x) => x.way === 'kids')!;
    expect(attachable(p.g, 'site', kids)).toEqual([{ path: 'site-b/page-b', how: 'move', of: 'site-b' }]);
    await giveTo(p.d, 'site-b/page-b', 'site');
    expect((await at.read()).paths).toEqual(['site', 'site-b', 'site/page-a', 'site/page-b']);
  });
});
