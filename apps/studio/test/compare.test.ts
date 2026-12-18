import { beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { MemoryFileSystem, readRepository, type Repository } from '@foligraph/core';
import { NodeFileSystem } from '@foligraph/core/node';
import { around, compare, differences, inWords, isOf, onlyInside, tally, viewDifferences, type Comparison } from '../lib/studio/compare';
import { createEntry, deleteEntries, link, moveTo, placeChild, placeLink, removeView, saveView, setBody, setEdgeProp, setField, unlink, writeModel, type Draft } from '../lib/studio/edits';
import { StudioGraph, typeNode } from '../lib/studio/graph';
import { addField, addRelation, allowTarget, changeField, forbidTarget, setArrange } from '../lib/studio/model';
import { addType } from '../lib/studio/create';
import { addRule } from '../lib/studio/views';
import { netOf } from '../lib/studio/net';
import { moved, runs, words } from '../lib/studio/sequence';

const at = (name: string) => fileURLToPath(new URL(`../../../fixtures/${name}`, import.meta.url));
const LOBBY = 'casino/pages/lobby';
const SITE = 'casino/sites/kestrel-lane';

let files: Record<string, string>;
let casino: Repository;
beforeAll(async () => {
  const disk = new NodeFileSystem(at('casino'));
  files = {};
  const walk = async (dir: string): Promise<void> => {
    for (const it of await disk.list(dir)) {
      const p = dir ? `${dir}/${it.name}` : it.name;
      if (it.kind === 'directory') await walk(p);
      else if (/\.(json|md)$/.test(p)) files[p] = await disk.readText(p);
    }
  };
  await walk('');
  casino = await readRepository(new MemoryFileSystem(files));
});

const filesOf = async (fs: MemoryFileSystem) => {
  const out: Record<string, string> = {};
  const walk = async (dir: string): Promise<void> => {
    for (const it of await fs.list(dir)) {
      const p = dir ? `${dir}/${it.name}` : it.name;
      if (it.kind === 'directory') await walk(p);
      else out[p] = await fs.readText(p);
    }
  };
  await walk('');
  return out;
};
/** The casino after these edits, each made as the Studio makes it, compared with the casino as it is. */
async function after(...edits: ((d: Draft) => Promise<unknown>)[]): Promise<{ c: Comparison; repo: Repository; now: Record<string, string> }> {
  const fs = new MemoryFileSystem(files);
  for (const run of edits) {
    const r = await readRepository(fs);
    await run({ fs, config: r.config, g: new StudioGraph(r.graph, r.metamodel), views: r.views });
  }
  const repo = await readRepository(fs);
  return { c: compare(casino, repo), repo, now: await filesOf(fs) };
}
const signs = (c: Comparison) => Object.fromEntries([...c.signs].sort());

describe('two versions as one graph', () => {
  it('has no sign where nothing differs, in any example', async () => {
    for (const name of ['casino', 'acme-content', 'app-demo']) {
      const [a, b] = [await readRepository(new NodeFileSystem(at(name))), await readRepository(new NodeFileSystem(at(name)))];
      const c = compare(a, b);
      expect(signs(c), name).toEqual({});
      expect(c.quiet).toEqual([]);
      expect(c.g.entries.size).toBe(a.graph.size);
    }
  });

  it('tells what was added, changed and removed, still holds what was removed, and tells the ties between them', async () => {
    const promotion = 'casino/promotions/winter-reload';
    const game = [...casino.graph.values()].find((e) => e.type === 'SlotGame' || /slots\//.test(e.path))!.path;
    let section = '';
    const { c } = await after(
      async (d) => (section = await createEntry(d, { type: 'Section', parent: 'casino/sections', title: 'Spring' })),
      (d) => link(d, LOBBY, 'content', section, 1),
      (d) => setField(d, game, 'title', 'Another name'),
      (d) => deleteEntries(d, promotion),
    );
    expect(c.signs.get(section)).toBe('added');
    expect(c.signs.get(LOBBY)).toBe('changed');
    expect(c.signs.get(game)).toBe('changed');
    expect(c.signs.get(promotion)).toBe('removed');
    expect(c.is.entry(promotion)).toBeUndefined();
    expect(c.g.name(promotion)).toBe(c.was.name(promotion));
    expect(c.tie(LOBBY, section)).toBe('added');
    expect(c.tie(section, LOBBY)).toBe('added');
    const from = casino.graph.get(promotion)!.relations;
    const to = Object.values(from).flat()[0]?.to;
    if (to) expect(c.tie(promotion, to)).toBe('removed');
    expect(c.tie(SITE, LOBBY)).toBeUndefined();
    // The graph draws it, with the lines to it.
    const net = netOf(around(c, 'content'), 'change:x', around(c, 'content').all());
    expect(net.inside.has(promotion) && net.inside.has(section)).toBe(true);
    expect(net.lines.some((l) => c.tie(l.from, l.to) === 'added')).toBe(true);
  });

  it('puts what was removed back where it stood, and keeps the layout a page stands in now', async () => {
    const parts = casino.graph.get(LOBBY)!.relations.content!.map((e) => e.to);
    const layout = casino.graph.get(LOBBY)!.relations.layout![0]!.to;
    const { c } = await after(
      (d) => unlink(d, LOBBY, 'content', parts[2]!),
      (d) => link(d, LOBBY, 'layout', 'casino/layouts/landing'),
    );
    expect(c.g.to(LOBBY, 'content')).toEqual(parts);
    expect(c.tie(LOBBY, parts[2]!)).toBe('removed');
    expect(c.signs.has(parts[2]!)).toBe(false);
    expect(c.g.to(LOBBY, 'layout')).toEqual(['casino/layouts/landing', layout]);
    expect(c.g.frameOf(LOBBY)).toBe('casino/layouts/landing');
  });

  it('knows an entry that is kept elsewhere, and does not call every link to it changed', async () => {
    const { c } = await after(
      (d) => moveTo(d, LOBBY, 'casino/pages', 'entrance'),
      (d) => setField(d, 'casino/pages/entrance', 'title', 'Entrance'),
    );
    expect(signs(c)).toEqual({ 'casino/pages/entrance': 'changed' });
    expect(c.from.get('casino/pages/entrance')).toBe(LOBBY);
    expect(c.tie(SITE, 'casino/pages/entrance')).toBeUndefined();
    const d = differences(c, 'casino/pages/entrance');
    expect(d.place).toEqual({ was: LOBBY, is: 'casino/pages/entrance' });
    expect(d.fields.map((f) => [f.label, f.was, f.is])).toEqual([['Title', 'Lobby', 'Entrance']]);
    // A whole folder moved: one thing moved.
    const folder = await after((x) => moveTo(x, 'casino/pages', 'casino', 'screens'));
    expect(signs(folder.c)).toEqual({ 'casino/screens': 'changed' });
    expect(folder.c.from.get('casino/screens/lobby')).toBe(LOBBY);
  });

  it('marks every difference, and counts what no sign tells', async () => {
    const help = [...casino.graph.values()].find((e) => e.children.length > 2 && e.path.split('/').length > 1)!;
    const edge = [...casino.graph.values()].flatMap((e) => Object.entries(e.relations).flatMap(([r, list]) => (casino.metamodel.relations[r]?.props?.length && list.length ? [{ e: e.path, r, to: list[0]!.to }] : [])))[0]!;
    const prop = casino.metamodel.relations[edge.r]!.props![0]!;
    const { c, now } = await after(
      (d) => setField(d, LOBBY, 'title', 'Hall'),
      (d) => setBody(d, 'casino/promotions/weekend-cashback', 'Other words.\n'),
      (d) => placeLink(d, LOBBY, 'content', 'casino/sections/lobby/about', 0),
      (d) => placeChild(d, help.path, help.children.at(-1)!, 0),
      (d) => setEdgeProp(d, edge.e, edge.r, edge.to, prop.name, prop.type === 'boolean' ? true : prop.type === 'date' ? '2031-01-01' : 'new'),
      (d) => moveTo(d, 'casino/providers/aurora', 'casino/providers', 'boreal'),
      (d) => deleteEntries(d, 'casino/promotions/winter-reload'),
      (d) => writeModel(d, addType(addField(d.g.mm, 'Page', 'Mood', 'text').mm, 'Poster', undefined)!.mm),
      (d) => writeModel(d, allowTarget(d.g.mm, 'pages', 'Site', 'Banner')),
      (d) => saveView(d, { ...addRule(d.views.games!, [], { field: 'title', contains: 'a' }) }),
      (d) => removeView(d, Object.keys(d.views).find((v) => v !== 'games')!),
      (d) => saveView(d, { name: 'fresh', root: { type: 'Page' }, follow: [] }),
    );
    const back = new Map([...c.from].map(([a, b]) => [b, a]));
    const idOf = (file: string) => {
      const entry = /^content\/(.*)\/(meta\.json|index\.md)$/.exec(file)?.[1];
      if (entry) return back.get(entry) ?? entry;
      const [, folder, name] = /^(model\/types|model\/relations|views)\/(.*)\.json$/.exec(file) ?? [];
      return folder === 'views' ? `view:${name}` : folder === 'model/types' ? typeNode(name!) : `relation:${name}`;
    };
    const differ = [...new Set([...Object.keys(files), ...Object.keys(now)])].filter((f) => files[f] !== now[f]);
    expect(differ.length).toBeGreaterThan(11);
    for (const f of differ) {
      const id = idOf(f);
      const reordered = [...c.signs.keys()].some((p) => id.startsWith(`${p}/`) && differences(c, p).links.some((l) => l.key === 'contains' && l.list.some((x) => x.moved)));
      const relation = id.startsWith('relation:') && [...c.signs.keys()].some((t) => t.startsWith('type:') && differences(c, t).links.some((l) => l.key === id.slice(9)));
      expect(c.signs.has(id) || reordered || relation || c.quiet.includes(f), `${f} is told`).toBe(true);
    }
    // And nothing has a sign without a difference to show.
    for (const [id] of c.signs) {
      if (id.startsWith('view:')) {
        const v = viewDifferences(c, id.slice(5));
        expect(v.about.length + v.lines.filter((l) => l.side !== 'same').length > 0 || onlyInside(v), id).toBe(true);
        continue;
      }
      const d = differences(c, id);
      expect(d.fields.length + d.links.length + d.own.length + (d.place ? 1 : 0) + (d.text ? 1 : 0), id).toBeGreaterThan(0);
    }
  });
});

describe('only what changed', () => {
  it('is what changed, what it is tied to and the way to it', async () => {
    const game = casino.graph.get('casino/games/slots')!.children[0]!;
    const { c } = await after((d) => setField(d, game, 'title', 'Another name'));
    expect(inWords(tally(c, isOf('content')))).toBe('1 changed');
    const g = around(c, 'content');
    expect(g.entries.size).toBeGreaterThan(1);
    expect(g.entries.size).toBeLessThan(c.g.entries.size / 2);
    const tied = c.g.groups(game).flatMap((x) => x.ids);
    for (const id of [game, ...tied]) expect(g.entries.has(id), id).toBe(true);
    // Nothing in it leads to what is left out.
    for (const id of g.all()) for (const x of g.groups(id)) for (const to of x.ids) expect(g.entries.has(to)).toBe(true);
    expect(g.look(game).hue).toBe(c.g.look(game).hue);
  });

  it('is the same for the model: a new field, a link that went, a type that was removed', async () => {
    const { c } = await after(
      (d) => writeModel(d, setArrange(changeField(addField(d.g.mm, 'Page', 'Mood', 'text').mm, 'Page', 'route', { required: false }), 'Section', 'row')),
      (d) => writeModel(d, addRelation(forbidTarget(d.g.mm, 'parts', 'HeroCarousel', 'Banner'), 'Page', 'Market', 'Sold in', { many: true }).mm),
    );
    expect(signs(c)).toEqual({ 'type:HeroCarousel': 'changed', 'type:Page': 'changed', 'type:Section': 'changed' });
    expect(c.tie('type:HeroCarousel', 'type:Banner')).toBe('removed');
    expect(c.tie('type:Page', 'type:Market')).toBe('added');
    const page = differences(c, 'type:Page');
    expect(page.own.map((f) => [f.label, f.sign])).toContainEqual(['Mood', 'added']);
    expect(page.own.find((f) => f.name === 'route')?.about.map((x) => [x.label, x.was, x.is])).toEqual([['Needed', true, undefined]]);
    expect(page.links.map((l) => [l.label, l.list.map((x) => [x.id, x.sign])])).toEqual([['Sold in', [['type:Market', 'added']]]]);
    const g = around(c, 'model');
    expect(g.types()).toEqual(expect.arrayContaining(['Page', 'Section', 'HeroCarousel', 'Banner', 'Market']));
    expect(g.types().length).toBeLessThan(c.g.types().length);
    // It says how many entries a type really has.
    expect(g.look('type:Page').sub).toBe(c.is.look('type:Page').sub);
    const back = compare({ ...casino, metamodel: c.is.mm }, { ...casino, metamodel: { ...c.is.mm, types: Object.fromEntries(Object.entries(c.is.mm.types).filter(([t]) => t !== 'Market')) } });
    expect(back.signs.get('type:Market')).toBe('removed');
    expect(back.g.mm.types.Market).toBeTruthy();
  });
});

describe('what was and what is', () => {
  it('tells fields, words, the order of parts and what is said on a link', async () => {
    const parts = casino.graph.get(LOBBY)!.relations.content!.map((e) => e.to);
    const { c } = await after(
      (d) => setField(d, LOBBY, 'title', 'Hall'),
      (d) => setBody(d, LOBBY, 'Every game, slots and tables.\n'),
      (d) => placeLink(d, LOBBY, 'content', parts[4]!, 0),
    );
    const d = differences(c, LOBBY);
    expect(d.fields.map((f) => [f.label, f.was, f.is])).toEqual([['Title', 'Lobby', 'Hall']]);
    expect(d.text?.is).toBe('Every game, slots and tables.\n');
    const [order] = d.links;
    expect(d.links.length).toBe(1);
    // One was moved; the others only made room.
    expect(order!.list.filter((l) => l.moved).map((l) => [l.id, l.was, l.is])).toEqual([[parts[4], 5, 1]]);
    expect(order!.list.map((l) => l.id)).toEqual([parts[4], ...parts.filter((p) => p !== parts[4])]);
  });

  it('tells which words of a text came and went', () => {
    expect(words('Play the best slots tonight.', 'Play the new slots tonight.')).toEqual([
      { side: 'same', text: 'Play the ' },
      { side: 'was', text: 'best' },
      { side: 'is', text: 'new' },
      { side: 'same', text: ' slots tonight.' },
    ]);
    expect(words('zażółć gęślą', 'zażółć jaźń')).toEqual([{ side: 'same', text: 'zażółć ' }, { side: 'was', text: 'gęślą' }, { side: 'is', text: 'jaźń' }]);
    expect(words('', 'New')).toEqual([{ side: 'is', text: 'New' }]);
    for (const [a, b] of [['a b c d', 'b d e'], ['one, two', 'one two'], ['', ''], ['x\n\ny', 'x\n\nz y']] as const) {
      const w = words(a, b);
      expect(w.filter((x) => x.side !== 'is').map((x) => x.text).join('')).toBe(a);
      expect(w.filter((x) => x.side !== 'was').map((x) => x.text).join('')).toBe(b);
    }
    expect(runs([1, 2, 3], [4, 5], 2).map((r) => r.side)).toEqual(['was', 'is']);
    expect(moved(['a', 'b', 'c', 'd'], ['d', 'a', 'x', 'b'])).toEqual(['d']);
  });

  it('reads a view line by line, and tells which entries it gained and lost', async () => {
    const title = casino.graph.get(casino.graph.get('casino/games/slots')!.children[0]!)!.fields.title as string;
    const { c } = await after((d) => saveView(d, { ...addRule(d.views.games!, [], { field: 'title', is: title }), title: 'One game' }));
    const v = viewDifferences(c, 'games');
    expect(v.sign).toBe('changed');
    expect(v.about.map((f) => [f.was, f.is])).toEqual([['Games', 'One game']]);
    expect(v.lines.filter((l) => l.side === 'is').map((l) => l.text.trim())).toEqual([`only where title is ${title}`]);
    expect(v.lines.filter((l) => l.side === 'was')).toEqual([]);
    expect(v.gains).toEqual([]);
    expect(v.loses.length).toBeGreaterThan(3);
  });

  it('shows all of what was added or removed as one side only', async () => {
    const { c } = await after((d) => deleteEntries(d, 'casino/promotions/winter-reload'));
    const d = differences(c, 'casino/promotions/winter-reload');
    expect(d.sign).toBe('removed');
    expect(d.fields.length).toBeGreaterThan(0);
    expect(d.fields.every((f) => f.is === undefined && f.was !== undefined)).toBe(true);
    const type = compare({ ...casino, metamodel: { ...casino.metamodel, types: Object.fromEntries(Object.entries(casino.metamodel.types).filter(([t]) => t !== 'Market')) } }, casino);
    const t = differences(type, 'type:Market');
    expect(t.sign).toBe('added');
    expect(t.own.every((f) => f.sign === 'added')).toBe(true);
  });
});
