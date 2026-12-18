import { beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { fieldsOf, linksOf, readRepository, validateRepository, type Links, type Repository, type ViewDefinition } from '@foligraph/core';
import { NodeFileSystem } from '@foligraph/core/node';
import { MemoryFileSystem } from '@foligraph/core';
import { entryHref, findingHref, hrefOf, parseAddress, START } from '../lib/studio/address';
import { createEntry, deleteEntries, fitView, link, moveTo, newErrors, saveView, setField, unlink, writeModel, type Draft } from '../lib/studio/edits';
import { groupNode, libraryNode, StudioGraph, typeNode } from '../lib/studio/graph';
import { addRelation, addField, allowTarget, extendType, removeField, setArrange, setRole } from '../lib/studio/model';
import { addSubtype, addType, newFields } from '../lib/studio/create';
import { isWithin } from '../lib/studio/parts';
import { Recorder, restore } from '../lib/studio/record';
import { addRule, addStep, asSteps, removeStep, ruleChoices, ruleValues, ruleWords, stepChoices, stepWalk, turnRule, viewName, walkOf } from '../lib/studio/views';
import { boxes, HEAD, MIN, Nesting, type Box } from '../lib/studio/nest';
import { human, keyOf, lower, plural, titled } from '../lib/studio/words';

const at = (name: string) => fileURLToPath(new URL(`../../../fixtures/${name}`, import.meta.url));

/** A fixture in memory, so that edits stay out of the repository. */
async function inMemory(name: string): Promise<MemoryFileSystem> {
  const disk = new NodeFileSystem(at(name));
  const files: Record<string, string> = {};
  const walk = async (dir: string): Promise<void> => {
    for (const it of await disk.list(dir)) {
      const p = dir ? `${dir}/${it.name}` : it.name;
      if (it.kind === 'directory') await walk(p);
      else if (/\.(json|md)$/.test(p)) files[p] = await disk.readText(p);
    }
  };
  await walk('');
  return new MemoryFileSystem(files);
}

let casino: Repository;
let g: StudioGraph;
let links: Links;
beforeAll(async () => {
  casino = await readRepository(new NodeFileSystem(at('casino')));
  g = new StudioGraph(casino.graph, casino.metamodel);
  links = linksOf(casino.graph, casino.metamodel);
});
const LOBBY = 'casino/pages/lobby';
const SITE = 'casino/sites/kestrel-lane';
const SLOT = 'casino/sections/frame/page-content';

describe('the graph the Studio walks', () => {
  it('begins with what the sites are, and ends at anything', () => {
    const starts = g.starts();
    expect(starts[0]!.ids.map((p) => g.entry(p)!.type).sort()).toEqual(['Casino', 'Site']);
    // The one made of most first.
    expect(g.entry(starts[0]!.ids[0]!)!.type).toBe('Casino');
    // The way to any entry begins in the first column, and each step hangs off the one before.
    const first = new Set(starts.flatMap((s) => s.ids));
    for (const p of g.all()) {
      const way = g.trail(p);
      expect(way.at(-1)).toBe(p);
      expect(first.has(way[0]!), p).toBe(true);
      way.slice(1).forEach((id, i) => expect(g.groups(way[i]!).some((x) => x.ids.includes(id)), `${way[i]} → ${id}`).toBe(true));
    }
  });

  it('shows everything a node is tied to once, with what it may still be given', () => {
    const groups = g.groups(LOBBY);
    const parts = groups.find((x) => x.part && x.many)!;
    expect(parts.ids).toEqual(g.to(LOBBY, parts.relation!));
    expect(parts.can).toContain('Section');
    expect(groups.filter((x) => x.way === 'in').flatMap((x) => x.ids).length).toBeGreaterThan(0);
    expect(new Set(groups.map((x) => x.key)).size).toBe(groups.length);
  });

  it('walks the metamodel the same way', () => {
    const page = g.groups(typeNode('Page'));
    expect(page.find((x) => x.way === 'kinds')!.ids).toEqual([typeNode('LegalPage')]);
    expect(page.some((x) => x.way === 'out' && x.ids.includes(typeNode('Section')))).toBe(true);
    expect(page.some((x) => x.way === 'in' && x.ids.includes(typeNode('Site')))).toBe(true);
    expect(g.trail(typeNode('LegalPage'))).toEqual([typeNode('Page'), typeNode('LegalPage')]);
  });

  it('keeps every colour when a type is added', () => {
    const more = new StudioGraph(casino.graph, addType(casino.metamodel, 'Author', undefined)!.mm);
    for (const t of g.types().filter((x) => g.of(x).length)) expect(more.hue(t), t).toBe(g.hue(t));
  });

  it('says in words who sees an entry', () => {
    const limited = g.all().filter((p) => g.conditions(p).length);
    expect(limited.length).toBeGreaterThan(5);
    for (const p of limited) for (const c of g.conditions(p)) expect(c.text).not.toMatch(/\/|undefined/);
  });

  it('does not offer a whole as a part of its own part', () => {
    const part = g.groups(LOBBY).find((x) => x.part && x.many)!.ids[0]!;
    expect(isWithin(casino.graph, casino.metamodel, LOBBY, part)).toBe(true);
    expect(isWithin(casino.graph, casino.metamodel, part, LOBBY)).toBe(false);
  });

  it.each(['app-demo', 'acme-content'])('reads %s, which knows no composition of its own kind', async (name) => {
    const r = await readRepository(new NodeFileSystem(at(name)));
    const other = new StudioGraph(r.graph, r.metamodel);
    expect(other.starts()[0]!.ids.length).toBeGreaterThan(0);
    for (const p of other.all()) {
      expect(other.trail(p).at(-1)).toBe(p);
      expect(other.look(p).name).not.toBe('');
    }
    for (const t of other.types()) expect(other.trail(typeNode(t)).at(-1)).toBe(typeNode(t));
  });
});

describe('the hierarchy as nested boxes', () => {
  const draw = (n: Nesting, path: string[] = [], w = 1400, h = 900) => boxes(n, n.way(path), w, h);
  const within = (d: Box[], path: string[]) => d.filter((b) => b.path.length === path.length + 1 && path.every((id, i) => b.path[i] === id)).map((b) => b.id);
  const everywhere = (n: Nesting) => {
    const met = new Set<string>();
    const go = (way: ReturnType<Nesting['way']>) => n.kids(way).forEach((k) => (met.add(k.id), go([...way, k])));
    go([]);
    return met;
  };

  it('has the lobby in its casino, with its sections in their order and its layout', () => {
    const n = new Nesting(g, { level: 'content' });
    const top = draw(n).boxes;
    expect(top[0]!.id).toBe(SITE);
    expect(within(top, [SITE])).toEqual(g.groups(SITE).filter((x) => x.part && x.way === 'out').flatMap((x) => x.ids));
    const lobby = draw(n, [SITE, LOBBY]).boxes;
    const [layout] = g.to(LOBBY, 'layout');
    expect(within(lobby, [SITE, LOBBY])).toEqual([layout]);
    expect(within(lobby, [SITE, LOBBY, layout!])).toEqual(g.to(layout!, 'parts'));
    expect(within(lobby, [SITE, LOBBY, layout!, SLOT])).toEqual(g.to(LOBBY, 'content'));
  });

  it('arranges a page as its parts stand: under each other, and side by side where the metamodel says so', () => {
    const n = new Nesting(g, { level: 'content' });
    const { boxes: all, height } = draw(n, [SITE, LOBBY], 1400, 300);
    // Everything in it is drawn, however high it gets.
    expect(height).toBeGreaterThan(300);
    expect(all.filter((b) => b.state === 'shut')).toEqual([]);
    const of = new Map<string, Box[]>();
    for (const b of all) if (b.parent) of.set(b.parent, [...(of.get(b.parent) ?? []), b]);
    let beside = 0;
    for (const b of all) {
      const kids = of.get(b.key) ?? [];
      if (kids.length < 2) continue;
      const tops = new Set(kids.map((k) => Math.round(k.y)));
      const row = ['Columns', 'Header', 'HeroCarousel'].includes(g.entry(b.id)!.type);
      expect(tops.size, b.id).toBe(row ? 1 : kids.length);
      if (row) beside++;
    }
    expect(beside).toBeGreaterThan(2);
    // What is added at the place of the page is added to the page.
    expect(all.find((b) => b.id === SLOT)!.takes).toBe(LOBBY);
    expect(all.find((b) => b.id === g.to(LOBBY, 'layout')[0])!.takes).toBe(g.to(LOBBY, 'layout')[0]);
    // Where a line is too narrow for all, it is broken.
    expect(new Set(of.get(draw(n, [SITE, LOBBY], 1400).boxes.find((b) => g.entry(b.id)!.type === 'Header')!.key)!.map((b) => b.y)).size).toBe(1);
    const narrow = draw(n, [SITE, LOBBY], 400).boxes;
    const header = narrow.find((b) => g.entry(b.id)!.type === 'Header')!;
    expect(new Set(narrow.filter((b) => b.parent === header.key).map((b) => b.y)).size).toBeGreaterThan(1);
  });

  it('guesses no arrangement: without the marks parts stand under each other, the layout as the last of them', () => {
    const mm = structuredClone(casino.metamodel);
    for (const t of Object.values(mm.types)) (delete t.arrange, delete t.slot);
    const other = new StudioGraph(casino.graph, mm);
    const n = new Nesting(other, { level: 'content' });
    const all = draw(n, [SITE, LOBBY]).boxes;
    expect(within(all, [SITE, LOBBY])).toEqual([...g.to(LOBBY, 'content'), ...g.to(LOBBY, 'layout')]);
    for (const b of all) for (const x of all) if (x !== b && x.parent === b.parent) expect(x.y, `${b.id} and ${x.id}`).not.toBe(b.y);
  });

  it('puts a page in its layout where folders say what is in what, and what it does not say is left as it is', async () => {
    const r = await readRepository(new NodeFileSystem(at('app-demo')));
    const other = new StudioGraph(r.graph, r.metamodel);
    expect(other.frameOf('app/pages/home')).toBe('app/layouts/landing');
    // It holds its layouts itself, and a page that names none has none.
    expect(other.frameOf('app')).toBeNull();
    expect(other.frameOf('app/pages/about')).toBeNull();
    const n = new Nesting(other, { level: 'content' });
    const home = draw(n, ['app', 'app/pages', 'app/pages/home']).boxes;
    const slot = home.find((b) => b.takes === 'app/pages/home')!;
    expect(home.filter((b) => b.parent === slot.key).map((b) => b.id)).toEqual(other.entry('app/pages/home')!.children);
    // A subpage is a page of its own, beside its parent's sections.
    expect(n.kids(n.way(['app', 'app/pages', 'app/pages/about'])).map((x) => x.id)).toContain('app/pages/about/careers');
  });

  it.each(['casino', 'app-demo', 'acme-content'])('has a place for every entry and every type of %s', async (name) => {
    const r = await readRepository(new NodeFileSystem(at(name)));
    const other = new StudioGraph(r.graph, r.metamodel);
    const content = new Nesting(other, { level: 'content' });
    const met = everywhere(content);
    for (const p of other.all()) {
      expect(met.has(p), p).toBe(true);
      expect(content.way([p]).at(-1)!.id).toBe(p);
    }
    const model = new Nesting(other, { level: 'model' });
    const types = everywhere(model);
    for (const t of other.types()) expect(types.has(typeNode(t)), t).toBe(true);
  });

  it.each([[1400, 900], [900, 600], [340, 600]])('draws each box in its own, beside the others, and large enough to read (%i × %i)', (w, h) => {
    const n = new Nesting(g, { level: 'content' });
    for (const path of [[], [SITE], [SITE, LOBBY], [libraryNode('Game')]]) {
      const { boxes: all, height } = draw(n, path, w, h);
      expect(height).toBeGreaterThanOrEqual(h);
      const by = new Map(all.map((b) => [b.key, b]));
      expect(by.size).toBe(all.length);
      for (const b of all) {
        expect(b.w).toBeGreaterThan(MIN.w - 1);
        expect(b.h).toBeGreaterThan(MIN.h - 1);
        const over = b.parent ? by.get(b.parent)! : { x: 0, y: -HEAD, w, h: height + HEAD };
        expect(b.x >= over.x && b.y >= over.y + HEAD && b.x + b.w <= over.x + over.w + 0.01 && b.y + b.h <= over.y + over.h + 0.01, b.key).toBe(true);
        for (const x of all) if (x !== b && x.parent === b.parent) expect(x.x >= b.x + b.w || b.x >= x.x + x.w || x.y >= b.y + b.h || b.y >= x.y + x.h, `${b.key} and ${x.key}`).toBe(true);
      }
    }
  });

  it('nests a view by its steps', () => {
    for (const v of Object.values(casino.views)) {
      const view = asSteps(v, g);
      const walk = walkOf(v, g, links);
      const n = new Nesting(g, { level: 'content', view: { view, walk, links } });
      expect(n.tops.map((x) => x.id)).toEqual(walk.start.kept);
      const met = everywhere(n);
      expect([...met].filter((p) => !walk.entries.has(p)), v.name).toEqual([]);
      expect([...walk.entries].filter((p) => !met.has(p)), v.name).toEqual([]);
    }
  });

  it('gives what a deep step leaves out to the box around it', () => {
    const view: ViewDefinition = { name: 'x', root: { entry: LOBBY }, follow: [{ relation: 'content', follow: [{ relation: 'parts', deep: true, where: [{ type: 'Widget' }] }] }] };
    const n = new Nesting(g, { level: 'content', view: { view, walk: walkOf(view, g, links), links } });
    // A section in a section is left out: its widgets are in the one around both.
    const [outer, inner] = g.to(LOBBY, 'content').flatMap((p) => g.to(p, 'parts').filter((x) => g.of('Section').includes(x)).map((x) => [p, x]))[0]!;
    const kids = n.kids(n.way([LOBBY, outer!])).map((x) => x.id);
    expect(kids.length).toBeGreaterThan(0);
    expect(kids.every((p) => g.of('Widget').includes(p))).toBe(true);
    expect(kids).toEqual(expect.arrayContaining(g.to(inner!, 'parts').filter((p) => g.of('Widget').includes(p))));
  });

  it('has types in what they are parts of, and kinds in what they are kinds of', () => {
    const n = new Nesting(g, { level: 'model' });
    const inside = (...way: string[]) => n.kids(n.way(way.map(typeNode))).map((x) => x.id);
    expect(n.tops[0]!.id).toBe(typeNode('Site'));
    expect(inside('Site')).toEqual(expect.arrayContaining([typeNode('Page'), typeNode('Casino')]));
    // A section is in a layout, also one of the page: there it is in the place of the page, and not drawn a second time.
    expect(inside('Site', 'Page')).toEqual([typeNode('Layout'), typeNode('LegalPage')]);
    expect(inside('Site', 'Page', 'Layout')).toEqual([typeNode('Section')]);
    const slot = ['Site', 'Page', 'Layout', 'Section', 'PageContent'];
    expect(inside(...slot)).toEqual([typeNode('Section')]);
    expect(inside(...slot, 'Section')).toEqual([]);
    // In the drawing too, with its name to read.
    const all = draw(n).boxes;
    const held = all.filter((b) => b.id === typeNode('Section')).map((b) => b.path.slice(-2)[0]);
    expect([...new Set(held)].sort()).toEqual([typeNode('Layout'), typeNode('PageContent')]);
    // What a kind takes over is not said again in it.
    expect(inside('Site', 'Page', 'LegalPage')).toEqual([]);
    // Said of no relation, the sections of a page are in the page itself.
    const mm = structuredClone(casino.metamodel);
    delete mm.relations.content!.into;
    const plain = new Nesting(new StudioGraph(casino.graph, mm), { level: 'model' });
    expect(plain.kids(plain.way(['Site', 'Page'].map(typeNode))).map((x) => x.id)).toContain(typeNode('Section'));
  });
});

describe('the kinds of a type in the nested view', () => {
  const inField = (b: Box, f: { x: number; y: number; w: number; h: number }) => b.x >= f.x && b.y >= f.y && b.x + b.w <= f.x + f.w + 0.01 && b.y + b.h <= f.y + f.h + 0.01;
  const ids = (list: Box[]) => list.map((b) => b.id).sort();

  it('have a field of their own in its box, apart from its parts', () => {
    const { boxes: all, bands } = boxes(new Nesting(g, { level: 'model' }), [], 1400, 900);
    const section = all.find((b) => b.id === typeNode('Section') && b.state === 'open')!;
    const field = bands.find((f) => f.parent === section.key)!;
    expect(field.id).toBe(section.id);
    const inside = all.filter((b) => b.parent === section.key);
    expect(ids(inside.filter((b) => b.kindOf))).toEqual(['Columns', 'Footer', 'Header', 'PageContent'].map(typeNode));
    expect(ids(inside.filter((b) => !b.kindOf))).toEqual([typeNode('Widget')]);
    // Also where there are only kinds, or only parts.
    expect(bands.map((f) => f.id)).toEqual(expect.arrayContaining(['Site', 'Page', 'Widget', 'Game'].map(typeNode)));
    expect(bands.map((f) => f.id)).not.toContain(typeNode('Promotion'));
  });

  it.each([['casino', 1400, 900], ['casino', 1060, 924], ['casino', 700, 700], ['casino', 340, 600], ['app-demo', 900, 600], ['acme-content', 1400, 900]] as const)('are all in it and nothing else is: %s, %i × %i', async (name, w, h) => {
    const r = await readRepository(new NodeFileSystem(at(name)));
    const other = new StudioGraph(r.graph, r.metamodel);
    const n = new Nesting(other, { level: 'model' });
    for (const way of [[], ...other.types().map((t) => n.way([typeNode(t)]))]) {
      const { boxes: all, bands, height } = boxes(n, way, w, h);
      expect(height).toBeLessThanOrEqual(Math.max(h * 2.5, 1600));
      const by = new Map(all.map((b) => [b.key, b]));
      for (const b of all) {
        const over = b.parent ? by.get(b.parent)! : null;
        const of = over?.id ?? way.at(-1)?.id;
        const field = bands.find((f) => f.parent === b.parent);
        const kind = !!of?.startsWith('type:') && b.id.startsWith('type:') && other.mm.types[b.id.slice(5)]!.extends === of.slice(5);
        // A part of the same kind as its whole, at the place of the page, is a part.
        if (b.kindOf) expect(kind, b.key).toBe(true);
        expect(!!field && inField(b, field), b.key).toBe(!!b.kindOf);
        if (over) expect(inField(b, over), b.key).toBe(true);
        for (const x of all) if (x !== b && x.parent === b.parent) expect(x.x >= b.x + b.w || b.x >= x.x + x.w || x.y >= b.y + b.h || b.y >= x.y + x.h, `${b.key} and ${x.key}`).toBe(true);
      }
      for (const f of bands) for (const b of all) if (b.parent === f.parent && !b.kindOf) expect(b.x >= f.x + f.w || f.x >= b.x + b.w || b.y >= f.y + f.h || f.y >= b.y + b.h).toBe(true);
    }
  });
});

describe('the groups of the model in the nested view', () => {
  const groups = (n: Nesting) => n.kids([]).filter((k) => k.rest);
  const read = async (name: string) => {
    const r = await readRepository(new NodeFileSystem(at(name)));
    return new StudioGraph(r.graph, r.metamodel);
  };

  it('are boxes around what is in nothing else, in the order they have in the lists, each thing once', async () => {
    for (const name of ['casino', 'app-demo', 'acme-content']) {
      const other = await read(name);
      for (const level of ['model', 'content'] as const) {
        const n = new Nesting(other, { level });
        const order = other.groupNames().map(groupNode);
        const drawn = groups(n).map((k) => k.id);
        expect(drawn, `${name} ${level}`).toEqual(order.filter((x) => drawn.includes(x)));
        const typeOf = (id: string) => (id.startsWith('type:') ? id.slice(5) : id.slice(4));
        for (const k of groups(n)) for (const x of n.kids([k])) expect(groupNode(other.mm.types[typeOf(x.id)]!.group!), x.id).toBe(k.id);
        // What stands beside them is built, is an entry, or is in no group.
        const free = n.kids([]).filter((k) => !k.rest && !other.entries.has(k.id));
        for (const k of free) expect(!other.mm.types[typeOf(k.id)]!.group || other.tops.includes(typeOf(k.id)), `${name}: ${k.id}`).toBe(true);
        const all = [...free, ...groups(n).flatMap((k) => n.kids([k]))].map((k) => k.id);
        expect(new Set(all).size).toBe(all.length);
      }
    }
  });

  it('hold in the casino what is not in the site', () => {
    const n = new Nesting(g, { level: 'model' });
    expect(n.kids([]).map((k) => k.id)).toEqual([typeNode('Site'), ...['casino', 'compliance', 'game-data', 'games', 'promotions', 'widget-parts'].map(groupNode)]);
    const of = (name: string) => n.kids(n.way([groupNode(name)])).map((k) => k.id);
    expect(of('casino')).toEqual([typeNode('Audience')]);
    expect(of('compliance')).toEqual(['HelpOrganisation', 'Market', 'PaymentMethod', 'SaferGamblingTool'].map(typeNode));
    // The way to a type goes through its group, also when only the type is named.
    expect(n.way([typeNode('Slot')]).map((k) => k.id)).toEqual([groupNode('games'), typeNode('Game'), typeNode('Slot')]);
    // In one group there is nothing to mark.
    expect(groups(new Nesting(g, { level: 'model', group: 'games' }))).toEqual([]);
    const content = new Nesting(g, { level: 'content' });
    expect(content.way([libraryNode('Market')]).map((k) => k.id)).toEqual([groupNode('compliance'), libraryNode('Market')]);
    for (const level of ['model', 'content'] as const) expect(draw(new Nesting(g, { level })).boxes.filter((b) => b.group).every((b) => b.state === 'open' && b.depth === 1)).toBe(true);
    const inside = { ...START, all: true, path: [groupNode('compliance')] };
    expect(parseAddress(new URL(hrefOf(inside), 'http://x').searchParams)).toEqual(inside);
  });

  const draw = (n: Nesting) => boxes(n, [], 1400, 900);
});

describe('what the metamodel says of its fields', () => {
  const renamed = () => {
    const mm = structuredClone(casino.metamodel);
    for (const t of Object.values(mm.types)) for (const f of t.fields) if (f.role) f.name = `x_${f.role}`;
    return mm;
  };

  it('names an entry by the field with the role, whatever it is called', () => {
    const mm = renamed();
    const entries = new Map([...casino.graph].map(([p, e]) => [p, p === LOBBY ? { ...e, fields: { x_title: 'Front', title: 'Not this' } } : e]));
    const other = new StudioGraph(entries, mm);
    expect(other.name(LOBBY)).toBe('Front');
    for (const t of Object.values(mm.types)) for (const f of t.fields) delete f.role;
    expect(new StudioGraph(entries, mm).name(LOBBY)).toBe('Lobby');
  });

  it('fills a new entry by the roles, and makes up nothing', () => {
    const made = newFields(renamed(), 'Slot', 'Book of Ra', 'book-of-ra');
    expect(made).toMatchObject({ x_title: 'Book of Ra', x_slug: 'book-of-ra' });
    const texts = g.fields('Slot').filter((f) => f.type === 'text' && !f.role).map((f) => f.name);
    expect(texts.length).toBeGreaterThan(0);
    for (const t of texts) expect(made).not.toHaveProperty(t);
  });

  it('says once how parts stand', () => {
    const { mm } = addSubtype(casino.metamodel, 'Columns', 'Thirds')!;
    expect(setArrange(mm, 'Thirds', 'row').types['Thirds']).not.toHaveProperty('arrange', 'row');
    expect(setArrange(mm, 'Thirds', 'column').types['Thirds']!.arrange).toBe('column');
    expect(setArrange(mm, 'Columns', 'column').types['Columns']!.arrange).toBeUndefined();
    expect(setArrange(mm, 'Page', 'row').types['Page']!.arrange).toBe('row');
  });

  it('gives a role to one field of a type', () => {
    const made = addType(casino.metamodel, 'Author', undefined)!;
    const two = addField(made.mm, made.name, 'Pen name', 'text');
    const roles = setRole(two.mm, made.name, two.name, 'title').types[made.name]!.fields.map((f) => [f.name, f.role]);
    expect(roles).toEqual([['title', undefined], ['penName', 'title']]);
  });

  it('limits an entry by nothing else', () => {
    const mm = structuredClone(casino.metamodel);
    for (const r of Object.values(mm.relations)) delete r.condition;
    for (const t of Object.values(mm.types)) for (const f of t.fields) delete f.condition;
    const other = new StudioGraph(casino.graph, mm);
    for (const p of other.all()) expect(other.conditions(p)).toEqual([]);
  });
});

describe('a view as a recipe', () => {
  const games: ViewDefinition = { name: 'games-here', title: 'Games here', root: { type: 'Game' }, follow: [] };

  it('offers only rules some of the entries pass, and says how many each keeps', () => {
    const { reached } = walkOf(games, g, links).start;
    expect(reached.length).toBe(g.of('Game').length);
    for (const c of ruleChoices(g, links, reached)) {
      expect(c.has, c.label).toBeGreaterThan(0);
      for (const v of ruleValues(g, links, reached, c.on)) {
        const walk = walkOf(addRule(games, [], v.rule), g, links);
        expect(walk.start.kept.length, `${c.label} is ${v.label}`).toBe(v.keeps);
      }
    }
  });

  it('turns a rule round, and reads it out', () => {
    const { reached } = walkOf(games, g, links).start;
    const one = addRule(games, [], { type: 'Slot' });
    const other = turnRule(one, [], 0);
    const [a, b] = [walkOf(one, g, links).start.kept, walkOf(other, g, links).start.kept];
    expect(a.length + b.length).toBe(reached.length);
    expect(ruleWords(g, one.where![0]!, reached)).toEqual({ what: 'Type', how: 'is', value: 'Slot' });
    expect(ruleWords(g, other.where![0]!, reached).how).toBe('is not');
    expect(turnRule(other, [], 0)).toEqual(one);
  });

  it('offers only steps that lead somewhere, and takes one out with what follows it', () => {
    const { kept } = walkOf(games, g, links).start;
    const choices = stepChoices(g, links, kept, []);
    for (const c of choices) {
      const walk = walkOf(addStep(games, [], c.step), g, links);
      expect(stepWalk(walk, [0]).reached.length, c.label).toBe(c.reaches);
      expect(c.reaches).toBeGreaterThan(0);
    }
    const two = addStep(addStep(games, [], choices[0]!.step), [0], choices[1]!.step);
    expect(two.follow![0]!.follow).toHaveLength(1);
    expect(removeStep(two, [0]).follow).toEqual([]);
  });

  it('shows a view of the older format in steps that reach the same', async () => {
    for (const name of ['app-demo', 'acme-content']) {
      const r = await readRepository(new NodeFileSystem(at(name)));
      const other = new StudioGraph(r.graph, r.metamodel);
      for (const v of Object.values(r.views)) {
        const steps = asSteps(v, other);
        expect(steps.follow, v.name).toBeDefined();
        expect(walkOf(steps, other).entries.size, v.name).toBe(walkOf(v, other).entries.size);
      }
    }
  });

  it('gives a view a free file name from its title', () => {
    expect(viewName({}, 'Łódź: new offers!')).toBe('lodz-new-offers');
    expect(viewName({ games }, 'Games')).toBe('games-2');
  });

  it('follows the model: a field that is gone is no longer sent, a rule on it stays for the checks', () => {
    const v: ViewDefinition = { ...games, fields: ['title', 'summary'], where: [{ field: 'summary' }], follow: [{ relation: 'provider' }, { relation: 'nothing' }] };
    const mm = { ...casino.metamodel, types: Object.fromEntries(Object.entries(casino.metamodel.types).map(([n, t]) => [n, { ...t, fields: t.fields.filter((f) => f.name !== 'summary') }])) };
    expect(fitView(v, mm)).toEqual({ ...v, fields: ['title'], follow: [{ relation: 'provider' }] });
    // An empty list would send everything.
    expect(fitView({ ...games, fields: ['summary'] }, mm).fields).toEqual(['summary']);
  });
});

describe('edits, and taking them back', () => {
  const draft = async (fs: MemoryFileSystem, record = true) => {
    const r = await readRepository(fs);
    const recorder = new Recorder(fs);
    return { d: { fs: record ? recorder : fs, config: r.config, g: new StudioGraph(r.graph, r.metamodel), views: r.views } as Draft, recorder, config: r.config };
  };
  const errors = async (fs: MemoryFileSystem) => validateRepository(await readRepository(fs)).filter((f) => f.severity === 'error').map((f) => f.message);
  const dump = async (fs: MemoryFileSystem, dir = ''): Promise<string[]> =>
    (await Promise.all((await fs.list(dir)).map(async (it) => {
      const p = dir ? `${dir}/${it.name}` : it.name;
      return it.kind === 'directory' ? dump(fs, p) : [`${p}\n${await fs.readText(p)}`];
    }))).flat().sort();

  const EDITS: [string, (d: Draft) => Promise<unknown>][] = [
    ['a value', (d) => setField(d, LOBBY, 'title', 'Main lobby')],
    ['a new section in a page', (d) => createEntry(d, { type: 'Section', title: 'Summer', from: { path: LOBBY, relation: 'content', index: 1 } })],
    ['a link taken out', (d) => unlink(d, LOBBY, 'content', d.g.to(LOBBY, 'content')[0]!)],
    ['a game deleted with the links to it', (d) => deleteEntries(d, d.g.of('Slot')[0]!)],
    ['an entry kept under another name', (d) => moveTo(d, d.g.of('Slot')[0]!, 'casino/games/slots', 'renamed')],
    ['a view', (d) => saveView(d, { name: 'mine', title: 'Mine', root: { type: 'Game' }, follow: [] })],
    ['a new kind of widget', (d) => writeModel(d, addSubtype(d.g.mm, 'Widget', 'Countdown')!.mm)],
    ['a field', (d) => writeModel(d, addField(d.g.mm, 'Page', 'Reading time', 'number').mm)],
    ['a link to a new type', (d) => {
      const made = addType(d.g.mm, 'author', undefined)!;
      return writeModel(d, addRelation(made.mm, 'Page', made.name, 'Written by').mm);
    }],
  ];
  it.each(EDITS)('%s: leaves the content valid, and is undone to the letter', async (_name, run) => {
    const fs = await inMemory('casino');
    const was = await dump(fs);
    const { d, recorder, config } = await draft(fs);
    await run(d);
    expect((await recorder.after()).size).toBeGreaterThan(0);
    expect(await dump(fs)).not.toEqual(was);
    expect(await errors(fs)).toEqual([]);
    await restore(fs, recorder.before, [config.contentDir, config.typesDir, config.viewsDir]);
    expect(await dump(fs)).toEqual(was);
  });

  it('puts a new part where it was asked for, and a moved entry is followed by its links', async () => {
    const fs = await inMemory('casino');
    const { d } = await draft(fs, false);
    const made = await createEntry(d, { type: 'Section', title: 'Summer', from: { path: LOBBY, relation: 'content', index: 1 } });
    const slot = d.g.of('Slot')[0]!;
    const by = d.g.from(slot).length;
    const now = await moveTo(d, slot, 'casino/games/slots', 'renamed');
    const after = (await draft(fs)).d.g;
    expect(after.to(LOBBY, 'content')[1]).toBe(made);
    expect(after.has(slot)).toBe(false);
    expect(after.from(now).length).toBe(by);
  });

  it('refuses a model with errors before anything is written', () => {
    const mm = casino.metamodel;
    expect(newErrors(casino.config, mm, allowTarget(mm, 'content', 'Page', 'NoSuchType')).length).toBeGreaterThan(0);
    expect(newErrors(casino.config, mm, removeField(mm, 'Page', 'seoTitle'))).toEqual([]);
  });

  it('makes a type a kind of one that has the same fields, and a type of its own again', () => {
    const menu = addType({ types: {}, relations: {} }, 'Menu', undefined)!;
    const top = addType(menu.mm, 'Top menu', undefined)!;
    const own = addField(top.mm, 'TopMenu', 'Colour', 'text').mm;
    const kind = extendType(own, 'TopMenu', 'Menu');
    expect(newErrors(casino.config, own, kind)).toEqual([]);
    expect(kind.types.TopMenu).toMatchObject({ extends: 'Menu', fields: [{ name: 'colour' }] });
    expect(fieldsOf(kind, 'TopMenu').map((f) => f.name).sort()).toEqual(['colour', 'title']);
    expect(extendType(kind, 'TopMenu', null).types.TopMenu!.fields).toEqual(own.types.TopMenu!.fields);
    // Under another name, what names the entries of the base names its own too.
    const other = { ...own, types: { ...own.types, TopMenu: { ...own.types.TopMenu!, fields: [{ name: 'label', type: 'text' as const, role: 'title' as const }] } } };
    expect(newErrors(casino.config, other, extendType(other, 'TopMenu', 'Menu'))).toEqual([]);
    // The same name for something else is still refused.
    const clash = { ...own, types: { ...own.types, TopMenu: { ...own.types.TopMenu!, fields: [{ name: 'title', type: 'number' as const }] } } };
    expect(newErrors(casino.config, clash, extendType(clash, 'TopMenu', 'Menu')).length).toBeGreaterThan(0);
  });

  it('links an entry once', async () => {
    const fs = await inMemory('casino');
    const { d } = await draft(fs, false);
    const first = d.g.to(LOBBY, 'content')[0]!;
    await link(d, LOBBY, 'content', first);
    expect((await draft(fs)).d.g.to(LOBBY, 'content').filter((p) => p === first)).toHaveLength(1);
  });
});

describe('addresses', () => {
  it('come back to the same place', () => {
    for (const a of [
      START,
      { ...START, view: 'games', lens: 'table' as const },
      { ...START, path: ['casino', LOBBY, libraryNode('Game')] },
      { ...START, lens: 'nest' as const, path: ['casino', LOBBY] },
      { ...START, level: 'model' as const, view: 'widgets', lens: 'table' as const, path: [typeNode('Page')] },
    ])
      expect(parseAddress(new URL(hrefOf(a), 'http://x').searchParams)).toEqual(a);
  });
  it('do not open what does not belong together', () => {
    expect(parseAddress(new URLSearchParams('see=model&as=gallery&at=casino&at=type:Page'))).toEqual({ ...START, level: 'model', lens: 'graph', path: ['type:Page'] });
  });
  it('lead from a finding to where it is put right', () => {
    expect(findingHref({ severity: 'error', code: 'x', message: '', entry: LOBBY })).toBe(entryHref(LOBBY));
    expect(findingHref({ severity: 'error', code: 'x', message: '', view: 'games' })).toBe('/?view=games');
    expect(findingHref({ severity: 'error', code: 'x', message: '', file: 'model/types/Page.json' })).toBe('/?see=model&on=type:Page');
  });
});

describe('names', () => {
  it('are made of keys, and keys of names', () => {
    expect(human('seoTitle')).toBe('Seo title');
    expect(plural('Category')).toBe('Categories');
    expect(plural('Hero')).toBe('Heroes');
    expect(lower('FAQ item')).toBe('FAQ item');
    expect(titled(' łąka ')).toBe('Łąka');
    expect(keyOf('Opening date')).toBe('openingDate');
    expect(keyOf('Żółta łódź')).toBe('zoltaLodz');
  });
});
