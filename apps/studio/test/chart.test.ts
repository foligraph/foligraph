import { beforeAll, describe, expect, it } from 'vitest';
import { readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { readRepository } from '@foligraph/core';
import { NodeFileSystem } from '@foligraph/core/node';
import { chartOf, keep, keepAll, NOTHING_PUT, readPut, type Chart, type Put, type Rect } from '../lib/studio/chart';
import { Arrangement } from '../lib/studio/cola';
import { groupNode, StudioGraph, typeNode } from '../lib/studio/graph';
import { CONTAINS, countOf, countSign, giveRole, LINKS, relate, ROLES, removeType } from '../lib/studio/model';
import { netOf } from '../lib/studio/net';
import { routes } from '../lib/studio/route';

const at = (name: string) => fileURLToPath(new URL(`../../../fixtures/${name}`, import.meta.url));
const FIXTURES = readdirSync(at('')).filter((n) => statSync(at(n)).isDirectory());
const graphs = new Map<string, StudioGraph>();
let g: StudioGraph;
beforeAll(async () => {
  for (const name of FIXTURES) {
    const repo = await readRepository(new NodeFileSystem(at(name)));
    graphs.set(name, new StudioGraph(repo.graph, repo.metamodel));
  }
  g = graphs.get('casino')!;
});

const hit = (a: Rect, b: Rect, by = 0) => a.x < b.x + b.w - by && b.x < a.x + a.w - by && a.y < b.y + b.h - by && b.y < a.y + a.h - by;
const holds = (a: Rect, b: Rect) => b.x >= a.x && b.y >= a.y && b.x + b.w <= a.x + a.w && b.y + b.h <= a.y + a.h;
/** What covers what: cards, folded groups, and areas with what is not of them. */
function covered(c: Chart): string[] {
  const solid = [...c.cards, ...c.areas.filter((a) => !a.open)];
  const out = solid.flatMap((a, i) => solid.slice(i + 1).filter((b) => hit(a, b)).map((b) => `${a.id} ${b.id}`));
  for (const a of c.areas.filter((x) => x.open)) {
    for (const s of [...solid, ...c.areas.filter((x) => x.open && x !== a)]) {
      const own = 'type' in s && s.group && groupNode(s.group) === a.id;
      if (own ? !holds(a, s) : hit(a, s)) out.push(`${a.id} ${s.id}`);
    }
  }
  return out;
}
/** The points of a line, its rounded corners as their tips. */
const pointsOf = (d: string) => [...d.matchAll(/([MLQ])([\d.-]+) ([\d.-]+)/g)].map((m) => ({ x: +m[2]!, y: +m[3]! }));
/** Which lines run through a card or a folded group that is none of their ends. */
const through = (c: Chart) =>
  c.wires.flatMap((w) => {
    const points = pointsOf(w.d);
    return [...c.cards, ...c.areas.filter((a) => !a.open)]
      .filter((r) => points.slice(1).some((q, i) => hit({ x: Math.min(points[i]!.x, q.x), y: Math.min(points[i]!.y, q.y), w: Math.abs(points[i]!.x - q.x) || 0.1, h: Math.abs(points[i]!.y - q.y) || 0.1 }, r, 1)))
      .map((r) => `${w.key} ${r.id}`);
  });
const open = (names: string[], to = true): Put => ({ ...NOTHING_PUT, groups: Object.fromEntries(names.map((n) => [n, to])) });

describe('the model as a graph', () => {
  it('covers nothing with anything, and leads no line through a card, however it is folded', () => {
    for (const [name, x] of graphs) {
      const groups = x.groupNames();
      const ways: [string, string | null, Put][] = [
        ['at first', null, NOTHING_PUT],
        ['all open', null, open(groups)],
        ['all folded', null, open(groups, false)],
        ['with attributes', null, { ...open(groups), rows: true }],
        ...groups.map((n): [string, string | null, Put] => [n, n, NOTHING_PUT]),
      ];
      for (const [way, group, put] of ways) {
        const c = chartOf(x, group, put);
        expect(covered(c), `${name}, ${way}`).toEqual([]);
        expect(through(c), `${name}, ${way}`).toEqual([]);
        for (const w of c.wires) expect(w.quiet && !w.text).toBe(false);
      }
    }
  });

  it('is read from left to right: what is made of others stands before them', () => {
    const c = chartOf(g, null, NOTHING_PUT);
    const x = (t: string) => c.cards.find((k) => k.type === t)!.x;
    expect(x('Site')).toBeLessThan(x('Page'));
    expect(x('Page')).toBeLessThan(x('Layout'));
    expect(x('Widget')).toBeLessThan(x('Banner'));
    const y = (n: string) => c.areas.find((a) => a.id === groupNode(n))!.y;
    expect(y('site')).toBeLessThan(y('sections'));
    expect(y('sections')).toBeLessThan(y('widgets'));
  });

  it('writes names only where they cover nothing', () => {
    const c = chartOf(g, null, open(g.groupNames()));
    const names = c.wires.filter((w) => w.text && !w.quiet).map((w) => ({ id: w.key, x: w.at.x - w.text.length * 3.4, y: w.at.y - 12, w: w.text.length * 6.8, h: 24 }));
    expect(names.length).toBeGreaterThan(c.wires.filter((w) => w.text).length / 2);
    expect(names.flatMap((a, i) => [...names.slice(i + 1), ...c.cards].filter((b) => hit(a, b)).map((b) => `${a.id} ${b.id}`))).toEqual([]);
  });

  it('keeps a card where it is put, and the others make room', () => {
    const c = chartOf(g, null, NOTHING_PUT);
    const [a, b] = [c.cards.find((k) => k.type === 'Columns')!, c.cards.find((k) => k.type === 'Header')!];
    const put = keep(c, NOTHING_PUT, a.id, { x: b.x + 20, y: b.y + 5 });
    const then = chartOf(g, null, put);
    expect(covered(then)).toEqual([]);
    const [p, q] = [a.id, typeNode('Section')].map((id) => then.cards.find((k) => k.id === id)!);
    const [p0, q0] = [{ x: b.x + 20, y: b.y + 5 }, c.cards.find((k) => k.type === 'Section')!];
    // Measured from a card that stayed.
    expect([p!.x - q!.x, p!.y - q!.y].map(Math.round)).toEqual([p0.x - q0.x, p0.y - q0.y].map(Math.round));
    expect(readPut(JSON.stringify(put))).toEqual(put);
    expect(readPut('{"at":{"a":[1]},"rows":3}')).toEqual(NOTHING_PUT);
  });

  it('is not arranged anew when a type or a relation is added', async () => {
    const c = chartOf(g, null, NOTHING_PUT);
    const { mm } = relate(g.mm, 'Logo', 'Section', CONTAINS);
    const more = new StudioGraph((await readRepository(new NodeFileSystem(at('casino')))).graph, mm);
    const then = chartOf(more, null, keepAll(c, NOTHING_PUT));
    const where = (z: Chart) => Object.fromEntries(z.cards.map((k) => [k.id, [Math.round(k.x), Math.round(k.y)]]));
    expect(where(then)).toEqual(where(c));
    expect(then.wires.length).toBe(c.wires.length + 1);
  });

  it('keeps the lines of a folded group at its node, and says how many types are in it', () => {
    const all = chartOf(g, null, open(g.groupNames()));
    const c = chartOf(g, null, { ...open(g.groupNames()), groups: { ...open(g.groupNames()).groups, games: false } });
    const games = c.areas.find((a) => a.id === groupNode('games'))!;
    expect([games.open, games.types.length]).toEqual([false, g.types().filter((t) => g.mm.types[t]!.group === 'games').length]);
    expect(c.cards.some((k) => k.group === 'games')).toBe(false);
    const inner = new Set(all.cards.filter((k) => k.group === 'games').map((k) => k.id));
    const led = new Set(all.wires.filter((w) => inner.has(w.from) !== inner.has(w.to)).map((w) => (inner.has(w.from) ? w.to : w.from)));
    expect(new Set(c.wires.filter((w) => w.from === games.id || w.to === games.id).map((w) => (w.from === games.id ? w.to : w.from)))).toEqual(led);
  });

  it('leads the kinds of one base to it as one line', () => {
    const boxes = [{ id: 'base', x: 0, y: 0, w: 200, h: 46 }, ...[0, 1, 2].map((i) => ({ id: `k${i}`, x: 280, y: i * 80, w: 200, h: 46 }))];
    const lines = routes(boxes, [0, 1, 2].map((i) => ({ key: `${i}`, from: `k${i}`, to: 'base', trunk: 'base' })));
    expect(new Set([...lines.values()].map((p) => JSON.stringify(p.at(-1)))).size).toBe(1);
  });
});

describe('a model begun from nothing', () => {
  const empty = { types: {}, relations: {} };
  const drawn = (mm: StudioGraph['mm']) => chartOf(new StudioGraph(new Map(), mm), null, NOTHING_PUT);
  it('is drawn at every step, whichever relation comes first', () => {
    expect(drawn(empty)).toMatchObject({ cards: [], areas: [], wires: [] });
    const type = (name: string) => ({ name, label: name, fields: [{ name: 'title', type: 'text' as const, required: true, role: 'title' as const }] });
    const mm = { types: { Page: type('Page'), Article: type('Article') }, relations: {} };
    expect(drawn(mm).cards.map((c) => c.type).sort()).toEqual(['Article', 'Page']);
    const made = ROLES.map((role) => giveRole(mm, 'Page', 'Article', role));
    for (const then of made) {
      const c = drawn(then);
      expect(c.cards.map((x) => x.type).sort(), JSON.stringify(then.relations)).toEqual(['Article', 'Page']);
      expect(c.wires.length).toBe(1);
    }
  });
});

describe('a type given another', () => {
  const type = (name: string) => ({ name, label: name, fields: [] });
  const bare = { types: { Layout: type('Layout'), Banner: type('Banner') }, relations: {} };
  const said = (mm: StudioGraph['mm']) => Object.values(mm.relations).map((r) => `${r.allow[0]!.from} ${r.label} ${r.allow[0]!.to} ${countSign(countOf(mm, r.name, 'Layout', 'Banner'))}`);

  it('is told by one of four answers what the other is to it, said once', () => {
    const says = (role: (typeof ROLES)[number]) => {
      const mm = giveRole(bare, 'Layout', 'Banner', role);
      // Said once, it is so: there is nothing more to make of it.
      expect(giveRole(mm, 'Layout', 'Banner', role), role).toBe(mm);
      return [mm.types.Banner!.extends ?? null, ...said(mm)];
    };
    expect(ROLES.map(says)).toEqual([[null, 'Layout Holds Banner 0..*'], [null, 'Layout Contains Banner 0..*'], [null, 'Layout Links to Banner 0..*'], ['Layout']]);
    // A base is no kind of its own kinds.
    const kind = giveRole(bare, 'Layout', 'Banner', 'kind');
    expect(giveRole(kind, 'Banner', 'Layout', 'kind')).toBe(kind);
  });

  it('says how many in the same edit, for these two alone', () => {
    const one = { many: false, required: true };
    for (const role of ['own', 'part', 'link'] as const) expect(said(giveRole(bare, 'Layout', 'Banner', role, { count: one })).at(-1), role).toMatch(/ 1$/);
    // Parts that are counted do not count those of another type: each has a relation that reads the same.
    const both = giveRole({ ...bare, types: { ...bare.types, Logo: type('Logo') } }, 'Layout', 'Logo', 'part');
    const then = giveRole(both, 'Layout', 'Banner', 'part', { count: one });
    const names = Object.values(then.relations).filter((r) => r.label === 'Contains');
    expect(names.length).toBe(2);
    expect(names.map((r) => r.allow.flatMap((p) => p.to))).toEqual([['Logo'], ['Banner']]);
  });

  it('calls a link in the words it is given; without them it reads "Links to", each one its own', () => {
    const shows = giveRole(bare, 'Layout', 'Banner', 'link', { words: 'shows' });
    expect(said(shows)).toEqual(['Layout Shows Banner 0..*']);
    const more = { ...bare, types: { ...bare.types, Logo: type('Logo') } };
    const two = giveRole(giveRole(more, 'Layout', 'Banner', 'link'), 'Layout', 'Logo', 'link');
    expect(Object.values(two.relations).map((r) => [r.label, r.inverseLabel, r.allow.flatMap((p) => p.to)])).toEqual([['Links to', 'Linked from', ['Banner']], ['Links to', 'Linked from', ['Logo']]]);
  });

  it('holds what belongs to it in the one containment, and keeps the parts it may share apart from it', () => {
    const own = giveRole(bare, 'Layout', 'Banner', 'own');
    expect(own.relations.holds).toMatchObject({ label: 'Holds', kind: 'containment', allow: [{ from: ['Layout'], to: ['Banner'] }] });
    const both = giveRole(own, 'Layout', 'Banner', 'part');
    expect(Object.values(both.relations).map((r) => [r.label, r.kind])).toEqual([['Holds', 'containment'], ['Contains', 'composition']]);
  });

  it('says a verb the type already has once, and tells a second one of that name by where it leads', () => {
    const any = relate(g.mm, 'Logo', 'TextBlock', { label: 'Shows', many: true });
    expect(relate(any.mm, 'Logo', 'Market', { label: 'Shows', many: true }).name).toBe(any.name);
    // One that leads to one at most is counted for each target: a text block and a logo, not one of the two.
    const ONE = { many: false, required: false };
    const one = relate(g.mm, 'Page', 'TextBlock', { label: 'Uses' }, ONE);
    expect(relate(one.mm, 'Page', 'TextBlock', { label: 'Uses' }, ONE)).toEqual(one);
    const two = relate(one.mm, 'Page', 'Logo', { label: 'Uses' }, ONE);
    expect(two.name).toBe(`${one.name}Logo`);
  });

  it('go with the type they alone led to', () => {
    const { mm, name } = relate(g.mm, 'Page', 'TextBlock', LINKS);
    const left = removeType(mm, 'TextBlock');
    expect(left.relations[name]).toBeUndefined();
    expect(Object.values(left.relations).every((r) => r.allow.length)).toBe(true);
  });
});

describe('the graph of the content folds', () => {
  const PANE = { width: 900, height: 700 };
  const LOBBY = 'casino/pages/lobby';
  const everything = (o: Record<string, boolean> | 'all' = {}) => netOf(g, 'everything', g.all(), undefined, undefined, o);

  it('holds in an entry what is in it alone; what is shared stays outside', () => {
    const net = everything('all');
    expect(net.folded.size).toBe(0);
    for (const [id, by] of net.holder) expect(net.lines.some((l) => l.from === by && l.to === id && l.part), `${by} ${id}`).toBe(true);
    const parts = new Map<string, Set<string>>();
    for (const l of net.lines) if (l.part) (parts.get(l.to) ?? parts.set(l.to, new Set()).get(l.to)!).add(l.from);
    for (const [id, by] of parts) if (by.size > 1) expect(net.holder.has(id), id).toBe(false);
  });

  it('keeps the lines of what is folded at the node it is folded into, with how many are in it', () => {
    const all = everything('all');
    const lobby = [...all.holder].filter(([id]) => {
      for (let h = all.holder.get(id); h; h = all.holder.get(h)) if (h === LOBBY) return true;
      return false;
    });
    const net = everything({ ...Object.fromEntries([...all.areas.keys()].map((id) => [id, true])), [LOBBY]: false });
    expect(net.folded.get(LOBBY)).toBe(lobby.length);
    const inner = new Set([LOBBY, ...lobby.map(([id]) => id)]);
    for (const l of all.lines) {
      const [a, b] = [l.from, l.to].map((id) => (inner.has(id) ? LOBBY : id));
      if (a !== b) expect(net.lines.some((x) => (x.from === a && x.to === b) || (x.from === b && x.to === a)), `${a} ${b}`).toBe(true);
    }
    expect(net.ids.some((id) => id !== LOBBY && inner.has(id))).toBe(false);
  });

  it('opens at first no more than can be read, and what holds one to be seen', () => {
    expect(everything().ids.length).toBeLessThan(g.all().length / 2);
    const deep = [...everything('all').holder.keys()].find((id) => !everything().ids.includes(id))!;
    expect(netOf(g, 'everything', g.all(), undefined, (id) => id === deep, {}).ids).toContain(deep);
  });

  it('draws an area around what it holds and nothing else', () => {
    for (const net of [everything(), everything('all'), netOf(g, 'view:x', g.all().filter((id) => id.includes('/pages/')), undefined, undefined, 'all')]) {
      const a = new Arrangement(net, (id) => g.look(id).name, PANE);
      const room = (id: string) => {
        const s = a.spots.get(id)!;
        return { x: s.x - s.width / 2, y: s.y - s.height / 2, w: s.width, h: s.height };
      };
      const areas = a.areas();
      expect([...areas.keys()].sort()).toEqual([...net.areas.keys()].sort());
      const inIt = (id: string, by: string): boolean => id === by || (net.holder.has(id) && inIt(net.holder.get(id)!, by));
      for (const [by, r] of areas) {
        for (const id of net.ids) expect(inIt(id, by) ? holds(r, room(id)) : !hit(r, room(id), 8), `${by} ${id}`).toBe(true);
        for (const [other, q] of areas) if (other !== by) expect(inIt(other, by) ? holds(r, q) : inIt(by, other) || !hit(r, q, 8), `${by} ${other}`).toBe(true);
      }
    }
  });
});
