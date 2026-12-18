import { beforeAll, describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { linksOf, readRepository, type ContentEntry, type ViewWalk } from '@foligraph/core';
import { NodeFileSystem } from '@foligraph/core/node';
import { Details } from '../components/studio/Details';
import { Side } from '../components/studio/Side';
import { UiContext, type Ui } from '../components/studio/Ui';
import { hrefOf, parseAddress, START, type Address } from '../lib/studio/address';
import { bodyText } from '../lib/studio/content';
import { dragged, EDGES, fold, FRAME, openSection, readFrame, showTab, type Frame } from '../lib/studio/frame';
import { groupNode, libraryNode, StudioGraph, typeNode } from '../lib/studio/graph';
import { Arrangement, NAME_H } from '../lib/studio/cola';
import { lifeOf } from '../lib/studio/life';
import { namesAfar, netOf, type Net } from '../lib/studio/net';
import { actOf, addsTo, docOf, homeOf, idsIn, kidsOf, leadTo, levelOf, listedIn, newTypes, placeOf, roots, viewNode, wayTo } from '../lib/studio/place';
import { StudioContext, type StudioSession } from '../lib/studio/session';
import { viewTitle, walkOf } from '../lib/studio/views';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => new URLSearchParams() }));
vi.mock('../lib/workspace', () => ({ useWorkspace: () => ({ latest: () => ({}), findings: [], changes: [], core: {}, fs: {}, config: {}, metamodel: {} }), useCurrentChange: () => null }));

const at = (name: string) => fileURLToPath(new URL(`../../../fixtures/${name}`, import.meta.url));
const FIXTURES = readdirSync(at('')).filter((n) => statSync(at(n)).isDirectory());
const read = async (name: string) => {
  const repo = await readRepository(new NodeFileSystem(at(name)));
  const g = new StudioGraph(repo.graph, repo.metamodel);
  const links = linksOf(repo.graph, repo.metamodel);
  const walks: Record<string, ViewWalk> = {};
  for (const v of Object.values(repo.views)) walks[v.name] = walkOf(v, g, links);
  return { repo, g, links, walks };
};

const LOBBY = 'casino/pages/lobby';
const SITE = 'casino/sites/kestrel-lane';
const noop = () => undefined;
let casino: Awaited<ReturnType<typeof read>>;
beforeAll(async () => {
  casino = await read('casino');
});

/** A part of the frame as it stands at an address. */
function draw(part: ReactNode, where: Address, chosen: string | null, frame: Partial<Frame> = {}): string {
  const { g, links, walks, repo } = casino;
  const session = { g, links, walks, views: repo.views, edit: async () => true, editModel: async () => true, undo: async () => undefined, canUndo: false, log: [], state: 'saved', settle: async () => undefined } as StudioSession;
  const ui = { at: where, go: noop, show: noop, open: noop, mark: noop, build: noop, enter: noop, change: null, chosen, frame: { ...FRAME, ...frame }, setFrame: noop, act: noop, fix: noop, fixing: null, setFixing: noop, pop: noop, fresh: null, setFresh: noop, step: null, setStep: noop, findings: new Map() } as Ui;
  return renderToStaticMarkup(createElement(StudioContext.Provider, { value: session }, createElement(UiContext.Provider, { value: ui }, part)));
}
/** The sections of the details, the open ones marked. */
const sections = (html: string) => [...html.matchAll(/<section class="ac( open)?" aria-label="([^"]*)"/g)].map((m) => ({ name: m[2], open: !!m[1] }));

describe('the parts around the document', () => {
  it('fold, are resized within their limits, and are found again as they were left', () => {
    expect([FRAME.side, FRAME.right, FRAME.bottom]).toEqual([true, true, false]);
    const left = showTab(dragged(fold(FRAME, 'side'), 'right', 4000), 'problems');
    expect(left).toMatchObject({ side: false, right: true, bottom: true, tab: 'problems' });
    expect(left.size.right).toBe(EDGES.right.max);
    expect(readFrame(JSON.stringify(left))).toEqual(left);
  });

  it('fold away when dragged far in, and come back as wide as they were', () => {
    const wide = dragged(FRAME, 'side', 300);
    const gone = dragged(wide, 'side', 40);
    expect(gone.side).toBe(false);
    expect(fold(gone, 'side')).toEqual(wide);
    expect(dragged(FRAME, 'side', EDGES.side.min - 20).size.side).toBe(EDGES.side.min);
  });

  it('start again from what cannot be read', () => {
    for (const text of [null, '', 'not json', 'null', '[]', '{"size":{"side":"wide"},"act":"tabs","section":4}']) expect(readFrame(text)).toEqual(FRAME);
    expect(readFrame('{"size":{"side":99999}}').size.side).toBe(EDGES.side.max);
  });
});

describe('where things are', () => {
  it('opens the page of a section chosen on the left, with the section chosen, and the address brings both back', () => {
    const { g } = casino;
    const section = kidsOf(g, LOBBY)[0]!;
    const to = { ...START, ...placeOf(g, section, { chain: [SITE, LOBBY, section] }) };
    expect(docOf(to)).toBe(LOBBY);
    expect(to.on).toBe(section);
    expect(idsIn(g, to, null)).toContain(section);
    expect(parseAddress(new URL(hrefOf(to), 'http://x').searchParams)).toEqual(to);
    // Chosen anywhere else, without the way to it, it opens the same page.
    expect(docOf({ ...START, ...placeOf(g, section) })).toBe(LOBBY);
  });

  it('begins with a document in every example', async () => {
    for (const name of FIXTURES) {
      const { g } = await read(name);
      const home = homeOf(g);
      expect(docOf(home), name).not.toBe('');
      expect(idsIn(g, home, null).length, name).toBeGreaterThan(0);
    }
  });

  it('begins with the model when there is no type, and with the content once there is one', () => {
    const type = (name: string) => ({ name, label: name, fields: [{ name: 'title', type: 'text' as const, required: true, role: 'title' as const }] });
    const bare = new StudioGraph(new Map(), { types: {}, relations: {} });
    expect(actOf(homeOf(bare))).toBe('model');
    const g = new StudioGraph(new Map(), { types: { Page: type('Page') }, relations: {} });
    expect(actOf(homeOf(g))).toBe('content');
    expect(docOf(homeOf(g))).toBe(libraryNode('Page'));
  });

  it('can make an entry of every kind of every type', async () => {
    for (const name of FIXTURES) {
      const { g } = await read(name);
      const all = g.types().filter((t) => !g.mm.types[t]!.abstract);
      expect([...newTypes(g)].sort(), name).toEqual([...all].sort());
    }
  });

  it('says what the new thing goes to before it is made', () => {
    const { g } = casino;
    const name = g.name(LOBBY);
    expect(addsTo(g, { ...START, path: [LOBBY], on: LOBBY })).toBe(`Add to ${name}`);
    expect(addsTo(g, { ...START, path: [LOBBY] }, 'Summer')).toBe(`Add “Summer” to ${name}`);
    // In the site, until the page in it is chosen.
    const [site] = LOBBY.split('/') as [string];
    expect([null, LOBBY].map((on) => addsTo(g, { ...START, path: [site], on }))).toEqual([`Add to ${g.name(site)}`, `Add to ${name}`]);
    // On a shelf its kind, with nothing chosen whatever may stand on its own.
    const shelf = libraryNode('Widget');
    expect(addsTo(g, { ...START, path: [shelf], on: shelf })).toBe('New widget');
    expect(addsTo(g, { ...START, all: true })).toBe('New entry');
    // What can have nothing in it: the one it stands in, and the button says which.
    const leaf = [...g.entries.keys()].find((p) => levelOf(g, { ...START, path: [LOBBY], on: p }).owner && levelOf(g, { ...START, path: [LOBBY], on: p }).owner !== p)!;
    expect(addsTo(g, { ...START, path: [LOBBY], on: leaf })).toBe(`Add to ${g.name(levelOf(g, { ...START, path: [LOBBY], on: leaf }).owner!)}`);
    // The same in the model.
    const model = { ...START, level: 'model' as const, path: [] };
    expect([addsTo(g, model), addsTo(g, { ...model, on: typeNode('Page') }), addsTo(g, model, 'Offer')]).toEqual(['New type', `Add to ${g.label('Page')}`, 'New type “Offer”']);
  });

  it('offers as new only what fits where the person is', async () => {
    const { g } = casino;
    const types = (at: Parameters<typeof levelOf>[1]) => {
      const l = levelOf(g, at);
      return { in: l.owner, can: [...new Set(l.owner === null ? l.can : l.groups.flatMap((x) => x.can))] };
    };
    const isOf = (t: string, base: string) => g.concrete(base).includes(t);
    // In a page, sections; its one layout is there already.
    const page = types({ ...START, path: [LOBBY], on: LOBBY });
    expect(page.in).toBe(LOBBY);
    expect(page.can.length).toBeGreaterThan(0);
    expect(page.can.every((t) => isOf(t, 'Section'))).toBe(true);
    // On a shelf, its kinds.
    const shelf = libraryNode('Widget');
    expect(types({ ...START, path: [shelf], on: shelf })).toEqual({ in: null, can: g.concrete('Widget') });
    // What can have nothing in it: what fits beside it, in the one it stands in.
    const leaf = g.all().find((p) => g.entry(p)!.type === 'Game' || g.entry(p)!.type === 'Slot')!;
    const games = libraryNode(g.rootOf(g.entry(leaf)!.type));
    expect(types({ ...START, path: [games], on: leaf })).toEqual({ in: null, can: g.concrete(g.rootOf(g.entry(leaf)!.type)) });
    // With nothing chosen, only what may stand on its own.
    const free = types({ ...START, all: true }).can;
    expect(free).toContain('Page');
    expect(free).not.toContain('MenuItem');
    // A model that says nothing of what is held has no entry hold anything.
    const bare = { types: Object.fromEntries(['Menu', 'Item'].map((name) => [name, { name, fields: [] }])), relations: { uses: { name: 'uses', allow: [{ from: ['Menu'], to: ['Item'] }] } } };
    const menu = { path: 'menu', type: 'Menu', fields: {}, relations: {}, children: [], body: '' };
    const small = new StudioGraph(new Map([['menu', menu]]), bare);
    expect(levelOf(small, { ...START, path: ['menu'], on: 'menu' })).toMatchObject({ owner: null, can: ['Menu'] });
  });

  it('has every entry of every example in the list on the left, box by box, and opens it in a document that holds it', async () => {
    expect(FIXTURES.length).toBeGreaterThanOrEqual(3);
    for (const name of FIXTURES) {
      const { g } = await read(name);
      const first = roots(g).flatMap((r) => r.ids);
      const listed = new Set(first);
      for (const id of listed) for (const k of listedIn(g, id)) listed.add(k);
      for (const p of g.all()) {
        expect(listed.has(p), `${name}: ${p} is listed`).toBe(true);
        const place = { ...START, ...placeOf(g, p) };
        expect(idsIn(g, place, null).includes(p), `${name}: ${docOf(place)} holds ${p}`).toBe(true);
      }
    }
  });

  it('lists what is built first, then what is shared, and what belongs to one entry only there', () => {
    const type = (name: string, base?: string) => ({ name, fields: [], ...(base ? { extends: base } : {}) });
    const types = Object.fromEntries([type('Site'), type('Page'), type('Section'), type('Widget'), type('Menu', 'Widget'), type('MenuItem'), type('Author')].map((t) => [t.name, t]));
    const allow = (from: string, to: string) => ({ from: [from], to: [to] });
    const mm = {
      types,
      relations: {
        holds: { name: 'holds', kind: 'containment' as const, many: true, allow: [allow('Site', 'Page'), allow('Menu', 'MenuItem')] },
        contains: { name: 'contains', kind: 'composition' as const, many: true, allow: [allow('Page', 'Section'), allow('Section', 'Widget')] },
        by: { name: 'by', allow: [allow('Page', 'Author')] },
      },
    };
    const entry = (path: string, t: string, children: string[] = [], contains: string[] = []) => [path, { path, type: t, fields: {}, relations: (contains.length ? { contains: contains.map((to) => ({ to })) } : {}) as Record<string, { to: string }[]>, children, body: '' }] as [string, ContentEntry];
    const g = new StudioGraph(new Map([entry('site', 'Site', ['site/page']), entry('site/page', 'Page', [], ['hero']), entry('hero', 'Section', [], ['menu']), entry('menu', 'Menu', ['menu/home']), entry('menu/home', 'MenuItem')]), mm);
    // A menu holds its items, but is no site.
    expect(g.tops).toEqual(['Site']);
    expect(roots(g).map((r) => [r.label, r.ids])).toEqual([
      ['Sites', ['site']],
      ['Shared', [libraryNode('Section'), libraryNode('Widget')]],
      ['Other', [libraryNode('Author')]],
    ]);
    expect(listedIn(g, 'site')).toEqual(['site/page']);
    expect(listedIn(g, 'menu')).toEqual(['menu/home']);
    // With no site yet, its shelf is there to begin at.
    expect(roots(new StudioGraph(new Map(), mm)).map((r) => [r.label, r.ids[0]])).toEqual([[null, libraryNode('Site')], ['Shared', libraryNode('Section')], ['Other', libraryNode('Author')]]);
  });

  it('lists the content by the groups of the model, and a type moved to another group with them', async () => {
    const listOf = (g: StudioGraph) => roots(g).map((r) => ({ key: r.key, label: r.label, ids: r.ids }));
    for (const name of FIXTURES) {
      const { g } = await read(name);
      const built = new Set(g.tops.map((t) => g.rootOf(t)));
      const rest = listOf(g).filter((r) => !built.has(r.key));
      // Each section is a group of the model, in the one order they have everywhere; what is in none is last, the shared ones first.
      const order = g.groupNames().map(groupNode);
      const inGroup = (r: { key: string }) => r.key.startsWith('group:');
      const named = rest.filter(inGroup).map((r) => r.key);
      expect(named, name).toEqual(order.filter((k) => named.includes(k)));
      expect(rest.slice(named.length).map((r) => r.key), name).toEqual(['shared', 'other'].filter((k) => rest.some((r) => r.key === k)));
      for (const r of rest) for (const id of r.ids) expect(g.mm.types[id.slice(4)]!.group ?? null, `${name}: ${id}`).toBe(inGroup(r) ? r.key.slice(6) : null);
      // Where a path begins is divided alike.
      const starts = g.starts().map((s) => s.key);
      expect(starts.filter((k) => !g.mm.types[k] && k), name).toEqual(order.filter((k) => starts.includes(k)));
    }
    const { g, repo } = casino;
    // What a site is built of comes first, from the widest down; the other groups by name.
    expect(g.groupNames()).toEqual(['site', 'sections', 'widgets', 'casino', 'casino-widgets', 'compliance', 'game-data', 'games', 'promotions', 'widget-parts']);
    const moved = (group?: string) => {
      const { group: _, ...game } = repo.metamodel.types.Game!;
      return listOf(new StudioGraph(repo.graph, { ...repo.metamodel, types: { ...repo.metamodel.types, Game: group ? { ...game, group } : game } }));
    };
    const GAMES = libraryNode('Game');
    const others = (list: ReturnType<typeof listOf>) => list.map((r) => ({ ...r, ids: r.ids.filter((id) => id !== GAMES) })).filter((r) => r.ids.length);
    const before = listOf(g);
    expect(before.find((r) => r.ids.includes(GAMES))!.key).toBe(groupNode('games'));
    expect(moved('promotions').find((r) => r.ids.includes(GAMES))!.key).toBe(groupNode('promotions'));
    expect(moved().at(-1)).toEqual({ key: 'other', label: 'Other', ids: [GAMES] });
    for (const list of [moved('promotions'), moved()]) expect(others(list)).toEqual(others(before));
    // The Studio adds no heading of its own.
    const html = draw(createElement(Side), { ...START, path: [SITE] }, SITE);
    const heads = [...html.matchAll(/<div class="sec"[^>]*>.*?<\/svg>([^<]*)</g)].map((m) => m[1]);
    expect(heads).toEqual(before.map((r) => r.label));
  });

  it('divides the types by what things are built of and by the groups of the model', async () => {
    const { g } = casino;
    const groupOf = (t: string) => g.mm.types[t]!.group ?? '';
    // The columns that the relations make, and then one of groups.
    const layers = g.layers();
    expect(layers.slice(0, -1).map((l) => l.map((x) => x.label))).toEqual([['Sites'], ['Pages and layouts'], ['Sections'], ['Widgets']]);
    const rest = layers.at(-1)!;
    expect(rest.map((x) => x.label)).toEqual(['Casino', 'Compliance', 'Game data', 'Games', 'Promotions', 'Widget parts']);
    for (const x of rest) for (const t of x.types) expect(groupNode(groupOf(t)), t).toBe(x.key);
    for (const name of FIXTURES) {
      const { g } = await read(name);
      // Every type is there once.
      expect(g.layers().flat().flatMap((x) => x.types).sort(), name).toEqual(g.types().sort());
    }
  });

  it('keeps the way of seeing from one document to the next: one for the content and its views, one for the model', () => {
    const { g } = casino;
    const page = { ...START, path: [SITE, LOBBY], lens: 'graph' as const };
    const content: Partial<Address>[] = [{ ...START, view: 'games' }, { ...START, all: true }, homeOf(g), { ...START, ...placeOf(g, 'casino/pages/slots') }];
    const model: Partial<Address>[] = [{ ...START, level: 'model' }, { ...START, level: 'model', view: 'widgets' }];
    const modes = { content: { lens: 'gallery' as const, beside: null }, model: { lens: 'table' as const, beside: 'nest' as const } };
    let at: Address = { ...page, ...modes.content };
    for (const to of [content[0]!, ...model, ...content.slice(1), model[0]!]) {
      at = leadTo(at, to, modes);
      expect({ lens: at.lens, beside: at.beside }, hrefOf(to)).toEqual(modes[at.level]);
    }
    // Never seen before, the model is the graph it is built on, and the content is nested.
    expect(leadTo(page, model[0]!, { content: modes.content })).toMatchObject({ lens: 'graph', beside: null });
    expect(leadTo(at, page, { model: modes.model })).toMatchObject({ lens: 'nest', beside: null });
    expect(hrefOf({ level: 'model' })).toBe('/?see=model');
    expect(parseAddress(new URLSearchParams('see=model')).lens).toBe('graph');
    // A link to a way of seeing that there is no more leads to the first one.
    expect(parseAddress(new URLSearchParams('at=casino&as=path&and=map&go=x'))).toMatchObject({ path: ['casino'], lens: 'nest', beside: null });
    // In the same document it is what is asked for.
    expect(leadTo(page, { lens: 'table' }, modes).lens).toBe('table');
  });

  it('finds the shortest way down to a node, and none to one that is not there', () => {
    const { g } = casino;
    const section = kidsOf(g, LOBBY)[0]!;
    expect(wayTo(g, [SITE], section)).toEqual([SITE, LOBBY, section]);
    expect(wayTo(g, [SITE], SITE)).toEqual([SITE]);
    expect(wayTo(g, [SITE], 'casino/pages/nowhere')).toEqual([]);
  });
});

describe('the names of relations', () => {
  it('are said from both ends in every example, and no entry has two of one name', async () => {
    for (const name of FIXTURES) {
      const { g } = await read(name);
      for (const r of Object.values(g.mm.relations)) {
        expect(r.label, `${name}: ${r.name}`).toBeTruthy();
        expect(r.inverseLabel, `${name}: ${r.name}`).toBeTruthy();
      }
      for (const p of g.all()) {
        const names = g.groups(p).filter((x) => x.way !== 'kids').map((x) => x.label);
        expect(new Set(names).size, `${name}: ${p} has ${names.join(', ')}`).toBe(names.length);
      }
    }
  });

  it('read "Contains" from the site to its lobby and "Part of" from the lobby back', () => {
    const { g } = casino;
    const down = g.groups(SITE).filter((x) => x.ids.includes(LOBBY)).map((x) => x.label);
    const up = g.groups(LOBBY).filter((x) => x.ids.includes(SITE)).map((x) => x.label);
    expect(down.some((l) => l.startsWith('Contains')), down.join(', ')).toBe(true);
    expect(up.some((l) => l.startsWith('Part of')), up.join(', ')).toBe(true);
  });

  it('may be left out: then it is read by its key', () => {
    const { g } = casino;
    const r = { ...g.mm.relations.shows!, label: undefined, inverseLabel: undefined };
    expect([g.relationLabel(r), g.backName(r)]).toEqual(['Shows', 'Rails']);
  });
});

describe('the details', () => {
  it('have one section open, the same one for the next entry that has it', () => {
    expect(openSection(['Fields', 'Text'], null)).toBe('Fields');
    expect(openSection(['Fields', 'Text'], 'Text')).toBe('Text');
    expect(openSection(['Fields', 'Parts'], 'Text')).toBe('Fields');
    expect(openSection(['Fields', 'Text'], '')).toBeNull();

    const { g } = casino;
    const [one, two] = g.all().filter((p) => bodyText(g.entry(p)!) && Object.keys(g.entry(p)!.fields).length > 1);
    for (const id of [one!, two!]) {
      const html = draw(createElement(Details, { open: true }), { ...START, ...placeOf(g, id) }, id, { section: 'Text' });
      expect(sections(html).filter((s) => s.open)).toEqual([{ name: 'Text', open: true }]);
      // Folded, the fields say how many of them are filled in.
      expect(html).toMatch(/<b>Fields<\/b><span>\d+<\/span>/);
    }
  });

  it('of a view begin with its filter, and the list on the left has only names and counts', () => {
    const { repo, walks } = casino;
    for (const v of Object.values(repo.views)) {
      const where = { ...START, view: v.name };
      expect(hrefOf(where)).toBe(`/?view=${v.name}`);
      const html = draw(createElement(Details, { open: true }), where, viewNode(v.name));
      expect(sections(html)[0], v.name).toEqual({ name: 'Filter', open: true });
      expect(html).toContain('class="recipe');
    }
    const list = draw(createElement(Side), { ...START, view: Object.keys(repo.views)[0]! }, null, { act: 'views' });
    expect(list).not.toContain('class="recipe');
    for (const v of Object.values(repo.views)) expect(list.replace(/&amp;/g, '&')).toContain(`<span class="tx">${viewTitle(v)}</span><small>${walks[v.name]!.entries.size}</small>`);
  });
});

describe('what a box with nothing in it shows', () => {
  it('is the pictures of what it points at, else their names, with no type known by name', () => {
    const { g } = casino;
    const of = (type: string) => g.all().filter((p) => g.entry(p)!.type === type);
    const reels = of('GameRail').map((p) => lifeOf(g, p));
    expect(reels.filter((l) => l.items.length > 2 && l.items.every((x) => x.picture) && !l.words.length).length).toBeGreaterThan(5);
    // One that names no games, as they are each player's own, says how it shows them.
    expect(reels.filter((l) => !l.items.length).map((l) => l.words.length > 0)).toEqual([true]);
    const menus = of('Nav').map((p) => lifeOf(g, p));
    expect(menus.length).toBeGreaterThan(0);
    expect(menus.every((l) => !l.items.length && l.words.length > 0)).toBe(true);

    // The Studio knows the examples' types only from their metamodels.
    const names = g.types().filter((t) => /[a-z][A-Z]/.test(t));
    expect(names).toContain('GameRail');
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}/${f.name}`) : /\.tsx?$/.test(f.name) ? [`${dir}/${f.name}`] : []));
    for (const dir of ['app', 'components', 'lib'])
      for (const file of files(fileURLToPath(new URL(`../${dir}`, import.meta.url)))) {
        const text = readFileSync(file, 'utf8');
        expect(names.filter((t) => new RegExp(`['"\`]${t}['"\`]`).test(text)), file).toEqual([]);
      }
  });
});

describe('a type in the details', () => {
  it('is only read there: it is edited on the graph of the model', () => {
    const html = draw(createElement(Details, { open: true }), { ...START, level: 'model', lens: 'nest' }, typeNode('Page'));
    expect(html).toContain('Edit on the graph');
    expect(html).not.toMatch(/contenteditable|<input|<select|<textarea|Delete/i);
    // An entry is edited in its details, as before.
    expect(draw(createElement(Details, { open: true }), { ...START, path: [SITE, LOBBY] }, LOBBY)).toContain('Delete');
  });
});

describe('a typical graph', () => {
  const PANE = { width: 800, height: 700 };
  const nameOf = (id: string) => casino.g.look(id).name;
  const pair = (l: { from: string; to: string }) => [l.from, l.to].sort().join('|');
  /** Those that stand in each other's room, their names with them. */
  const covered = (a: Arrangement) => {
    const s = [...a.spots.values()];
    return s.flatMap((p, i) => s.slice(i + 1).filter((q) => Math.abs(p.x - q.x) < (p.width + q.width) / 2 - 8 && Math.abs(p.y - q.y) < (p.height + q.height) / 2 - 8).map((q) => `${p.id} ${q.id}`));
  };

  it('has every entry once, one line between any two that are tied, and no node over another, its name with it', () => {
    const { g } = casino;
    for (const [doc, ids] of [['everything', g.all()], ['types', g.types().map(typeNode)]] as const) {
      const net = netOf(g, doc, ids);
      expect([...net.ids].sort()).toEqual([...ids].sort());
      expect(new Set(net.lines.map(pair)).size).toBe(net.lines.length);
      const a = new Arrangement(net, nameOf, PANE);
      expect(covered(a), doc).toEqual([]);
      for (const s of a.spots.values()) expect(s.height).toBeGreaterThanOrEqual(2 * s.r + (s.head ? 0 : NAME_H));
      // An open one is the head of its box, above all that is in it.
      for (const [id, held] of net.areas) {
        const head = a.spots.get(id)!;
        expect(head.head, id).toBe(true);
        for (const k of held) expect(a.spots.get(k)!.y - a.spots.get(k)!.height / 2, `${id} ${k}`).toBeGreaterThanOrEqual(head.y + head.height / 2);
      }
    }
    // The way of a line: from the whole to its part.
    const lobby = netOf(g, 'everything', g.all()).lines.filter((l) => pair(l) === pair({ from: LOBBY, to: kidsOf(g, LOBBY)[0]! }));
    expect(lobby).toMatchObject([{ from: LOBBY, part: true }]);
  });

  it('keeps a node where it was dragged, also when it is seen again, until it is arranged again', async () => {
    vi.stubGlobal('requestAnimationFrame', (run: () => void) => setTimeout(run, 0));
    vi.stubGlobal('cancelAnimationFrame', clearTimeout);
    const net = netOf(casino.g, LOBBY, idsIn(casino.g, { ...START, path: [SITE, LOBBY] }, null));
    const a = new Arrangement(net, nameOf, PANE);
    const rest = () => new Promise<void>((end) => a.settle(noop, end));
    await rest();
    // Dragged once it is at rest.
    const to = { x: a.spots.get(SITE)!.x + 400, y: a.spots.get(SITE)!.y - 300 };
    const end = rest();
    a.drag(SITE, to.x, to.y);
    await end;
    const then = { x: to.x - 200, y: to.y };
    a.drag(SITE, then.x, then.y);
    await new Promise((r) => setTimeout(r, 60));
    expect(Math.hypot(a.spots.get(SITE)!.x - then.x, a.spots.get(SITE)!.y - then.y)).toBeLessThan(2);
    a.drag(SITE, to.x, to.y);
    await rest();
    const near = (b: Arrangement) => Math.hypot(b.spots.get(SITE)!.x - to.x, b.spots.get(SITE)!.y - to.y);
    expect(near(a)).toBeLessThan(2);
    expect(covered(a)).toEqual([]);
    expect(near(new Arrangement(net, nameOf, PANE, a.kept))).toBeLessThan(2);
    expect(new Arrangement(net, nameOf, PANE).kept.pinned.size).toBe(0);
    vi.unstubAllGlobals();
  }, 20_000);

  it('of a view holds what the view comes to and nothing else; of a page also what it is tied to', () => {
    const { g, repo, walks } = casino;
    for (const v of Object.values(repo.views)) {
      const ids = idsIn(g, { ...START, view: v.name }, walks[v.name]!);
      const net = netOf(g, viewNode(v.name), ids);
      expect([...net.ids].sort(), v.name).toEqual([...ids].sort());
      expect(net.inside.size).toBe(ids.length);
    }
    const ids = idsIn(g, { ...START, path: [SITE, LOBBY] }, null);
    const net = netOf(g, LOBBY, ids);
    expect([...net.inside].sort()).toEqual([...ids].sort());
    const around = net.ids.filter((id) => !net.inside.has(id));
    // The site it is on, and the games its reels show; not the other pages in its layout.
    expect(around).toContain(SITE);
    expect(around.some((id) => /\/games\//.test(id))).toBe(true);
    expect(around.filter((id) => g.entry(id)!.type === 'Page' && !net.lines.some((l) => l.to === id))).toEqual([]);
    for (const l of net.lines) expect(net.inside.has(l.from) || net.inside.has(l.to)).toBe(true);
  });

  it('draws no more than can be laid out, the most tied first, and says how many are left out', () => {
    const { g } = casino;
    const net = netOf(g, 'everything', g.all(), 50);
    expect([net.ids.length, net.left]).toEqual([50, g.all().length - 50]);
    const all: Net = netOf(g, 'everything', g.all());
    const most = [...all.ids].sort((a, b) => all.ties.get(b)! - all.ties.get(a)!)[0]!;
    expect(net.ids).toContain(most);
    // From afar only names that have room are written.
    const heap = namesAfar(net, () => ({ x: 0, y: 0, r: 5, width: 80, height: 16 }));
    expect(heap.size).toBe(1);
    expect(namesAfar(net, (id) => ({ x: net.ids.indexOf(id) * 100, y: 0, r: 5, width: 80, height: 16 })).size).toBe(50);
  });

  it('knows WebCola in one file, at one version, and loads it when a graph is first seen', () => {
    const studio = fileURLToPath(new URL('..', import.meta.url));
    expect(JSON.parse(readFileSync(`${studio}/package.json`, 'utf8')).dependencies.webcola).toMatch(/^\d+\.\d+\.\d+$/);
    const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${dir}/${f.name}`) : /\.tsx?$/.test(f.name) ? [`${dir}/${f.name}`] : []));
    const all = ['app', 'components', 'lib'].flatMap((d) => files(`${studio}${d}`));
    const using = (what: RegExp) => all.filter((f) => what.test(readFileSync(f, 'utf8'))).map((f) => f.slice(studio.length));
    expect(using(/from 'webcola/)).toEqual(['lib/studio/cola.ts']);
    expect(using(/from '[^']*\/cola'/)).toEqual(['components/studio/GraphLens.tsx']);
    expect(using(/from '[^']*\/GraphLens'/)).toEqual([]);
  });
});
