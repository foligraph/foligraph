import { describe, expect, it } from 'vitest';
import { NodeFileSystem } from '../src/node.js';
import {
  affectedViews,
  MemoryFileSystem,
  planPublication,
  readRepository,
  resolveView,
  stepsOfView,
  validateRepository,
  walkView,
  type Repository,
  type ViewDefinition,
  type ViewNode,
} from '../src/index.js';

const CASINO = new URL('../../../fixtures/casino', import.meta.url).pathname;

const type = (name: string, more: object = {}) => ({ name, fields: [{ name: 'title', type: 'text' }, { name: 'device', type: 'text' }], ...more });
const files: Record<string, unknown> = {
  'foligraph.config.json': {},
  'model/types/Page.json': type('Page'),
  'model/types/Section.json': type('Section'),
  'model/types/Widget.json': type('Widget', { abstract: true }),
  'model/types/Rail.json': type('Rail', { extends: 'Widget', fields: [] }),
  'model/types/Game.json': type('Game'),
  'model/relations/parts.json': { name: 'parts', kind: 'composition', many: true, inverse: 'partOf', allow: [{ from: ['Page', 'Section'], to: ['Section', 'Widget'] }] },
  'model/relations/shows.json': { name: 'shows', many: true, inverse: 'rails', allow: [{ from: ['Rail'], to: ['Game'] }] },
  'content/home/meta.json': { type: 'Page', fields: { title: 'Home' }, relations: { parts: ['top', 'games'] } },
  'content/away/meta.json': { type: 'Page', fields: { title: 'Away' }, relations: { parts: ['top'] } },
  'content/top/meta.json': { type: 'Section', fields: { title: 'Top' }, relations: { parts: ['new'] } },
  'content/games/meta.json': { type: 'Section', fields: { title: 'Games', device: 'mobile' }, relations: { parts: ['top', 'hot'] } },
  'content/new/meta.json': { type: 'Rail', fields: { title: 'New' }, relations: { shows: ['frost', 'canyon'] } },
  'content/hot/meta.json': { type: 'Rail', fields: { title: 'Hot' }, relations: { shows: [{ to: 'frost' }] } },
  'content/frost/meta.json': { type: 'Game', fields: { title: 'Frost Fortune' } },
  'content/canyon/meta.json': { type: 'Game', fields: { title: 'Copper Canyon' } },
};

async function repository(view: object, more: Record<string, unknown> = {}): Promise<Repository> {
  const all = { ...files, 'views/v.json': { name: 'v', ...view }, ...more };
  const texts = Object.entries(all).flatMap(([k, v]) => [[k, JSON.stringify(v)], ...(k.endsWith('/meta.json') ? [[k.replace('meta.json', 'index.md'), '']] : [])]);
  return readRepository(new MemoryFileSystem(Object.fromEntries(texts)));
}
const list = (r: Repository) => resolveView(r.views.v!, r.graph, r.metamodel).document as ViewNode[];
const walked = (r: Repository) => walkView(r.views.v!, r.graph, r.metamodel);
const titles = (nodes: unknown) => (nodes as ViewNode[]).map((n) => n.fields.title);

describe('views as steps with rules', () => {
  it('keeps the entries that pass every rule: on a field, a type, a relation either way, and turned round', async () => {
    const kept = async (where: object[], root = 'Page') => walked(await repository({ root: { type: root }, where, follow: [] })).start.kept;
    expect(await kept([{ field: 'title', is: 'Home' }])).toEqual(['home']);
    expect(await kept([{ field: 'title', contains: 'AW' }])).toEqual(['away']);
    expect(await kept([{ relation: 'parts', is: 'games', not: true }])).toEqual(['away']);
    expect(await kept([{ field: 'device' }], 'Section')).toEqual(['games']);
    expect(await kept([{ relation: 'rails', is: 'hot' }], 'Game')).toEqual(['frost']);
    expect(await kept([{ type: 'Widget' }, { field: 'title', is: 'Hot' }], 'Widget')).toEqual(['hot']);
  });

  it('follows parts as deep as they go and other relations from them, and counts each entry once a step', async () => {
    const r = await repository({ root: { entry: 'home' }, follow: [{ relation: 'parts', deep: true, follow: [{ relation: 'shows' }] }] });
    expect(validateRepository(r)).toEqual([]);
    const w = walked(r);
    expect(w.start.follow[0]!.kept.sort()).toEqual(['games', 'hot', 'new', 'top']);
    expect(w.start.follow[0]!.follow[0]!.kept.sort()).toEqual(['canyon', 'frost']);
    expect(w.entries.size).toBe(7);
    const home = resolveView(r.views.v!, r.graph, r.metamodel).document as ViewNode;
    const [top, games] = home.relations!.parts as ViewNode[];
    expect(titles(top!.relations!.parts)).toEqual(['New']);
    expect(titles((games!.relations!.parts as ViewNode[])[0]!.relations!.parts)).toEqual(['New']);
    expect(titles((top!.relations!.parts as ViewNode[])[0]!.relations!.shows)).toEqual(['Frost Fortune', 'Copper Canyon']);
  });

  it('gives the place of an entry left out of a deep step to what it holds', async () => {
    const r = await repository({ root: { entry: 'home' }, follow: [{ relation: 'parts', deep: true, where: [{ type: 'Widget' }], fields: ['title'] }] });
    const home = resolveView(r.views.v!, r.graph, r.metamodel).document as ViewNode;
    expect(titles(home.relations!.parts)).toEqual(['New', 'New', 'Hot']);
    expect(walked(r).start.follow[0]!.kept.sort()).toEqual(['hot', 'new']);
    expect(walked(r).start.follow[0]!.reached).toHaveLength(4);
  });

  it('follows a relation backwards, and gives the paths of one it does not follow', async () => {
    const r = await repository({ root: { type: 'Game' }, follow: [{ relation: 'rails' }] });
    const frost = list(r).find((g) => g.path === 'frost')!;
    expect((frost.relations!.rails as ViewNode[]).map((n) => [n.path, n.relations!.shows])).toEqual([
      ['hot', ['frost']],
      ['new', ['frost', 'canyon']],
    ]);
  });

  it('stops at a circle of parts with a reference', async () => {
    const r = await repository({ root: { entry: 'home' }, follow: [{ relation: 'parts', deep: true }] }, { 'content/new/meta.json': { type: 'Section', fields: { title: 'New' }, relations: { parts: ['top'] } } });
    const home = resolveView(r.views.v!, r.graph, r.metamodel).document as ViewNode;
    const below = (n: ViewNode) => (n.relations!.parts as ViewNode[])[0]!;
    expect(below(below(below(home)))).toEqual({ $ref: 'top' });
  });

  it('builds a variant of some relations, fields and steps', async () => {
    const r = await repository({ root: { type: 'Page' }, follow: [{ relation: 'parts', follow: [{ relation: 'parts' }] }], variants: { top: { fields: ['title'], depth: 1 }, none: { relations: [] } } });
    const { pointer, objects } = await planPublication(r, { branch: 'main', commit: 'c1' });
    const doc = (variant: string) => JSON.parse(objects.get(pointer.views.v!.variants[variant]!)!) as ViewNode[];
    expect((doc('top')[1]!.relations!.parts as ViewNode[])[0]!.relations!.parts).toEqual(['new']);
    expect(doc('none')[1]!.relations!.parts).toEqual(['top', 'games']);
  });

  it('reports unknown names, a rule on a missing entry, a relation followed twice and the two formats mixed', async () => {
    const codes = async (view: object) => validateRepository(await repository(view)).map((f) => f.code);
    expect(await codes({ root: { type: 'Page' }, where: [{ field: 'nope', is: 1 }], follow: [{ relation: 'gone' }] })).toEqual(['view.unknown-field', 'view.unknown-relation']);
    expect(await codes({ root: { type: 'Game' }, where: [{ relation: 'rails', is: 'lost' }, { type: 'Nope' }], follow: [] })).toEqual(['view.unknown-entry', 'view.unknown-type']);
    expect(await codes({ root: { type: 'Page' }, follow: [{ relation: 'parts' }, { relation: 'parts' }] })).toEqual(['view.repeated-step']);
    expect(await codes({ root: { type: 'Page' }, follow: [{ relation: 'parts', deep: true, follow: [{ relation: 'parts' }] }] })).toEqual(['view.repeated-step']);
    expect((await codes({ root: { type: 'Page' }, follow: [], relations: [], depth: 0 })).length).toBeGreaterThan(0);
  });

  it('rebuilds a view when an entry its rules left out changes', async () => {
    const r = await repository({ root: { entry: 'home' }, follow: [{ relation: 'parts', where: [{ field: 'device', is: 'mobile' }] }] });
    const plan = await planPublication(r, { branch: 'main', commit: 'c1' });
    const changes = { entries: ['top'], added: [], views: [], metamodel: false };
    expect([...affectedViews(r, { pointer: plan.pointer, deps: plan.deps }, changes)]).toEqual(['v']);
    expect([...affectedViews(r, { pointer: plan.pointer, deps: plan.deps }, { ...changes, entries: ['canyon'] })]).toEqual([]);
  });

  it('says a view of the older format in steps that reach the same entries', async () => {
    const r = await readRepository(new NodeFileSystem(CASINO));
    const old: ViewDefinition = { name: 'old', root: { type: 'Page' }, relations: ['content', 'parts', 'shows', 'provider'], depth: 0, referenceDepth: 7 };
    const steps = stepsOfView(old, r.metamodel);
    expect(steps).toEqual([{ relation: 'content', follow: [{ relation: 'parts', deep: true, follow: [{ relation: 'shows', follow: [{ relation: 'provider' }] }] }] }]);
    const before = resolveView(old, r.graph, r.metamodel);
    const after = walkView({ root: old.root, follow: steps }, r.graph, r.metamodel);
    expect([...after.entries].sort()).toEqual([...before.deps].sort());
  });
});

describe('the casino views', () => {
  it('holds only what its rules keep: the games of one market, the offers for new players', async () => {
    const r = await readRepository(new NodeFileSystem(CASINO));
    const games = resolveView(r.views.westmere!, r.graph, r.metamodel).document as ViewNode[];
    expect(games.length).toBeGreaterThan(3);
    for (const g of games) {
      expect(r.graph.get(g.path)!.relations.availableIn!.map((e) => e.to)).toContain('casino/markets/westmere');
      expect((g.relations!.availableIn as ViewNode[]).map((m) => m.fields.name)).toEqual(['Westmere']);
    }
    const offers = walkView(r.views['new-players']!, r.graph, r.metamodel);
    expect(offers.start.kept.length).toBeLessThan(offers.start.reached.length);
    expect(offers.start.follow[0]!.kept.every((p) => r.graph.get(p)!.type === 'Bonus')).toBe(true);
  });
});
