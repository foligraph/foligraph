import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildView, readRepository, resolveView, validateRepository, childTypesOf, compositionsFrom, fieldsOf, hasSlot, isA, targetTypesOf, type ViewNode } from '../src/index.js';
import { NodeFileSystem } from '../src/node.js';

const CASINO = fileURLToPath(new URL('../../../fixtures/casino', import.meta.url));

describe('example 2: the site of an online casino as a graph of relation types', () => {
  it('passes the check: its types in ten groups, no findings', async () => {
    const repo = await readRepository(new NodeFileSystem(CASINO));
    expect(validateRepository(repo)).toEqual([]);
    expect(new Set(Object.values(repo.metamodel.types).map((t) => t.group))).toEqual(new Set(['site', 'sections', 'widgets', 'widget-parts', 'casino', 'casino-widgets', 'games', 'game-data', 'promotions', 'compliance']));
    expect(childTypesOf(repo.metamodel, 'Promotion')).toEqual(['Bonus', 'BonusTerms']);
    expect(childTypesOf(repo.metamodel, 'Slot')).toEqual([]);
  });

  it('resolves every view and publishes it', async () => {
    const repo = await readRepository(new NodeFileSystem(CASINO));
    for (const view of Object.values(repo.views)) {
      const { document } = resolveView(view, repo.graph, repo.metamodel);
      expect(Array.isArray(document) ? document.length : 1).toBeGreaterThan(0);
      const objects = new Map<string, string>();
      const built = await buildView(view, repo, objects);
      expect(objects.has(built.manifest.variants.full!)).toBe(true);
    }
  });

  it('shows a rail\'s games in order with the badges on the edges, and each game\'s provider and jackpot', async () => {
    const repo = await readRepository(new NodeFileSystem(CASINO));
    const lobby = resolveView(repo.views.lobby!, repo.graph, repo.metamodel).document as ViewNode;
    const inside = (n: ViewNode): ViewNode[] => [n, ...(((n.relations?.content ?? n.relations?.parts) as ViewNode[] | undefined) ?? []).flatMap(inside)];
    const rail = inside(lobby).find((c) => c.path === 'casino/widgets/game-rails/new-games')!;
    const games = rail.relations!.shows as ViewNode[];
    expect(games.map((g) => g.path)).toEqual(['comet-trail', 'deep-harbour', 'lantern-festival', 'frost-fortune'].map((g) => `casino/games/slots/${g}`));
    expect(games[0]!.edge).toEqual({ badge: 'new', pinnedUntil: '2027-01-15' });
    expect((games[1]!.relations!.provider as ViewNode).fields.name).toBe('Copperline Gaming');
    expect((games[3]!.relations!.jackpot as ViewNode).fields.kind).toBe('progressive');
  });

  it('follows relations backwards: what a market offers with launch dates, what a game counts for', async () => {
    const repo = await readRepository(new NodeFileSystem(CASINO));
    const markets = resolveView(repo.views.markets!, repo.graph, repo.metamodel).document as ViewNode[];
    const nordhavn = markets.find((m) => m.path === 'casino/markets/nordhavn')!;
    const offers = nordhavn.relations!.offers as ViewNode[];
    expect(offers.find((o) => o.path === 'casino/payments/topup-voucher')?.edge).toEqual({ launchDate: '2026-06-01' });
    expect((nordhavn.relations!.saferTools as ViewNode[])[0]!.edge).toEqual({ mandatory: true });
    const games = resolveView(repo.views.games!, repo.graph, repo.metamodel).document as ViewNode[];
    const lantern = games.find((s) => s.path === 'casino/games/slots/lantern-festival')!;
    expect((lantern.relations!.eligibleFor as ViewNode[]).map((e) => e.path)).toEqual(['casino/promotions/spring-spin-race']);
  });

  it('reports a game without its required provider, and an edge without a property its relation type requires', async () => {
    const repo = await readRepository(new NodeFileSystem(CASINO));
    const slot = repo.graph.get('casino/games/slots/copper-canyon')!;
    slot.relations = { ...slot.relations, provider: [] };
    repo.metamodel.relations.availableIn!.props!.find((p) => p.name === 'launchDate')!.required = true;
    const codes = validateRepository(repo).map((f) => `${f.code} ${f.entry} ${f.relation}`);
    expect(codes).toContain('content.required casino/games/slots/copper-canyon provider');
    expect(codes).toContain('content.required casino/promotions/weekend-cashback availableIn');
  });

  it('goes from a site down to a widget: site, page, layout, section, section in a section, widget', async () => {
    const { metamodel: mm } = await readRepository(new NodeFileSystem(CASINO));
    const to = (relation: string, from: string) => targetTypesOf(mm, mm.relations[relation]!, from)!;
    expect(to('pages', 'Site')).toContain('Page');
    expect(to('layout', 'Page')).toEqual(['Layout']);
    expect(to('parts', 'Layout')).toContain('Section');
    expect(to('content', 'Page')).toContain('Section');
    expect(to('parts', 'Section')).toEqual(expect.arrayContaining(['Section', 'Columns', 'GameRail', 'TextBlock']));
    expect(to('parts', 'Layout')).not.toContain('GameRail'); // a widget stands in a section
    // Everything a section shows is a widget, the casino's own too.
    const widgets = Object.values(mm.types).filter((t) => t.group === 'widgets' || t.group === 'casino-widgets').map((t) => t.name);
    for (const w of widgets) expect(isA(mm, w, 'Widget'), w).toBe(true);
    expect(mm.types.Widget!.abstract).toBe(true);
  });

  it('has no section outside a layout: those of a page go into the place its layout has for them', async () => {
    const { metamodel: mm, graph } = await readRepository(new NodeFileSystem(CASINO));
    const outside = compositionsFrom(mm, 'Page').filter((r) => targetTypesOf(mm, r, 'Page')!.includes('Section') && !r.into);
    expect(outside).toEqual([]);
    expect(mm.relations.content!.into).toBe('layout');
    const pages = [...graph.values()].filter((e) => e.relations.content?.length);
    expect(pages.length).toBe(10);
    for (const p of pages) expect(hasSlot(graph, mm, p.relations.layout![0]!.to), p.path).toBe(true);
  });

  it('is a site with extras for a casino', async () => {
    const { metamodel: mm } = await readRepository(new NodeFileSystem(CASINO));
    expect(isA(mm, 'Casino', 'Site')).toBe(true);
    expect(fieldsOf(mm, 'Casino').map((f) => f.name)).toEqual(expect.arrayContaining([...mm.types.Site!.fields.map((f) => f.name), 'minAge']));
    expect(mm.types.Site!.fields.map((f) => f.name)).not.toContain('minAge');
    // The general types know nothing of casinos.
    const general = Object.values(mm.types).filter((t) => ['site', 'sections', 'widgets'].includes(t.group!));
    expect(general.map((t) => t.name).filter((t) => ['Casino', 'GameRail', 'Game'].some((c) => isA(mm, t, c)))).toEqual([]);
  });

  it('is a graph: the help page is in two sites, a layout in several pages', async () => {
    const { graph } = await readRepository(new NodeFileSystem(CASINO));
    const by = (relation: string, to: string) => [...graph.values()].filter((e) => e.relations[relation]?.some((x) => x.to === to)).map((e) => e.path).sort();
    expect(by('pages', 'casino/pages/help')).toEqual(['casino/sites/help-centre', 'casino/sites/kestrel-lane']);
    expect(graph.get('casino/sites/help-centre')!.type).toBe('Site');
    expect(by('layout', 'casino/layouts/standard').length).toBeGreaterThan(2);
  });

  it('composes the frame once: the header and the footer with their menus, shared by the layouts', async () => {
    const repo = await readRepository(new NodeFileSystem(CASINO));
    const layouts = resolveView(repo.views.layouts!, repo.graph, repo.metamodel).document as ViewNode[];
    const standard = layouts.find((l) => l.path === 'casino/layouts/standard')!;
    const parts = (n: ViewNode) => n.relations!.parts as ViewNode[];
    expect(parts(standard).map((c) => c.type)).toEqual(['Header', 'PageContent', 'Footer', 'Columns']);
    const nav = parts(parts(standard)[0]!).find((c) => c.type === 'Nav')!;
    expect((nav.relations!.menu as ViewNode).children!.map((c) => c.fields.label)).toEqual(['Casino', 'Slots', 'Live casino', 'Table games', 'Jackpots', 'Promotions', 'VIP club']);
    const inside = (n: ViewNode): ViewNode[] => [n, ...((n.relations?.parts as ViewNode[] | undefined) ?? []).flatMap(inside)];
    expect(inside(parts(standard)[2]!).filter((c) => c.type === 'Nav').map((c) => c.fields.title)).toEqual(['Play', 'Help', 'Legal']);
    const users = [...repo.graph.values()].filter((e) => e.relations.parts?.some((x) => x.to === 'casino/sections/frame/header')).map((e) => e.path);
    expect(users.sort()).toEqual(['casino/layouts/browse', 'casino/layouts/standard']);
  });

  it('shows nothing that promotes play to players on a break', async () => {
    const { graph, metamodel } = await readRepository(new NodeFileSystem(CASINO));
    const quiet = [...graph.values()].filter((e) => e.type === 'Audience' && e.fields.marketingAllowed === false).map((e) => e.path);
    expect(quiet).toEqual(['casino/audiences/on-a-break']);
    const promoting = [...graph.values()].filter(
      (e) => e.type === 'Promotion' || e.type === 'PromotionList' || (isA(metamodel, e.type, 'Banner') && e.relations.promotes?.some((x) => x.to.startsWith('casino/promotions/'))),
    );
    expect(promoting.length).toBeGreaterThan(5);
    // Said on the entry itself, or on the sections it stands in.
    const guarded = (path: string): boolean => {
      const audiences = (graph.get(path)!.relations.shownTo ?? []).map((x) => x.to);
      if (audiences.length) return !quiet.some((q) => audiences.includes(q));
      // The campaign's own landing page has no audience: it is reached from an ad, and the platform turns such a player away.
      if (path === 'casino/pages/welcome') return true;
      const wholes = [...graph.values()].filter((e) => [...(e.relations.parts ?? []), ...(e.relations.content ?? [])].some((x) => x.to === path));
      return wholes.length > 0 && wholes.every((w) => guarded(w.path));
    };
    for (const e of promoting) expect(guarded(e.path), e.path).toBe(true);
    expect(graph.get('casino/sections/promotions/on-a-break')!.relations.shownTo).toEqual([{ to: 'casino/audiences/on-a-break' }]);
  });

  it('keeps no live data: a key to the platform in place of amounts, stakes, rankings and limits', async () => {
    const { metamodel } = await readRepository(new NodeFileSystem(CASINO));
    const keys = { Slot: 'gameId', LiveTable: 'gameId', TableGame: 'gameId', Jackpot: 'jackpotId', Tournament: 'tournamentId', Bonus: 'bonusCode' };
    for (const [type, key] of Object.entries(keys)) expect(fieldsOf(metamodel, type).find((f) => f.name === key)?.required, type).toBe(true);
    const live = /amount|balance|rtp|^(min|max)(Bet|Deposit)|seats|openHours|fee|players|ranking|winner|limit$|percent|wager|contribution|expiry/i;
    const named = [...Object.values(metamodel.types).map((t) => [t.name, t.fields] as const), ...Object.values(metamodel.relations).map((r) => [r.name, r.props ?? []] as const)];
    const found = named.flatMap(([of, fields]) => fields.filter((f) => live.test(f.name) && f.name !== 'showBalance').map((f) => `${of}.${f.name}`));
    expect(found).toEqual([]);
  });

  it('keeps a bonus as text and a code: its conditions beside the offer, its terms, and no numbers', async () => {
    const { graph, metamodel } = await readRepository(new NodeFileSystem(CASINO));
    expect(metamodel.types.Bonus!.fields.map((f) => [f.name, f.type])).toEqual([['title', 'text'], ['bonusCode', 'text'], ['kind', 'select'], ['conditions', 'text']]);
    const bonuses = [...graph.values()].filter((e) => e.type === 'Bonus');
    expect(bonuses.length).toBe(4);
    for (const b of bonuses) {
      expect(b.fields.conditions, b.path).toMatch(/18\+\. Terms apply\.$/);
      expect(graph.get(b.relations.terms![0]!.to)!.body.length, b.path).toBeGreaterThan(100);
    }
    // The share of a bet that counts is said in the terms alone.
    expect(graph.get('casino/promotions/welcome-offer/terms')!.body).toContain('European Roulette count for 10%');
  });

  it('names one language, the one its content is written in', async () => {
    const { graph, metamodel } = await readRepository(new NodeFileSystem(CASINO));
    expect(fieldsOf(metamodel, 'Casino').map((f) => f.name)).not.toContain('locales');
    expect(graph.get('casino/sites/kestrel-lane')!.fields.locale).toBe('en');
    for (const e of graph.values()) if (typeof e.fields.locale === 'string') expect(e.fields.locale, e.path).toMatch(/^en(-|$)/);
  });

  it('holds its pictures as drawings in its folder, each named by the hash of its content, all of them used', async () => {
    const { graph, metamodel } = await readRepository(new NodeFileSystem(CASINO));
    const used = new Set<string>();
    for (const e of graph.values()) for (const f of fieldsOf(metamodel, e.type)) if (f.type === 'asset' && e.fields[f.name]) used.add(e.fields[f.name] as string);
    const files = readdirSync(join(CASINO, 'assets'));
    expect(files.sort()).toEqual([...used].sort());
    for (const file of files) {
      const text = readFileSync(join(CASINO, 'assets', file), 'utf8');
      expect(file).toBe(`${createHash('sha256').update(text).digest('hex')}.svg`);
      expect(text).not.toMatch(/<script|\son\w+=|href|<image|<foreignObject/i); // a drawing only: no script, nothing loaded from elsewhere
    }
    const bare = [...graph.values()].filter((e) => ['Game', 'Banner', 'Logo'].some((t) => isA(metamodel, e.type, t)) && !(e.fields.thumbnail ?? e.fields.image));
    expect(bare.map((e) => e.path)).toEqual([]);
  });
});
