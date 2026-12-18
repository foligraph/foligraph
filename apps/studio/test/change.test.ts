import { beforeAll, describe, expect, it, vi } from 'vitest';
import { fileURLToPath } from 'node:url';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { linksOf, MemoryFileSystem, readRepository, type Repository } from '@foligraph/core';
import { NodeFileSystem } from '@foligraph/core/node';
import { Details } from '../components/studio/Details';
import { marksOf } from '../components/studio/Marks';
import { differing } from '../components/studio/NestLens';
import { Side } from '../components/studio/Side';
import { Studio } from '../components/studio/Studio';
import { UiContext, type Ui } from '../components/studio/Ui';
import { changeHref, hrefOf, LENSES, parseAddress, START, type Address, type Lens } from '../lib/studio/address';
import type { OpenChange } from '../lib/studio/change';
import { around, compare, isOf, type Comparison } from '../lib/studio/compare';
import { addType } from '../lib/studio/create';
import { createEntry, deleteEntries, placeLink, removeView, setBody, setField, writeModel, type Draft } from '../lib/studio/edits';
import { FRAME, type Frame } from '../lib/studio/frame';
import { StudioGraph, typeNode } from '../lib/studio/graph';
import { addField } from '../lib/studio/model';
import { boxes, Nesting } from '../lib/studio/nest';
import { netOf } from '../lib/studio/net';
import { actOf, docOf, isRoot, leadTo, placeOf } from '../lib/studio/place';
import { StudioContext, type StudioSession } from '../lib/studio/session';
import { walkOf } from '../lib/studio/views';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push() {}, replace() {} }), useSearchParams: () => new URLSearchParams() }));
const CHANGES = [
  { name: 'spring-lobby', branch: 'change/spring-lobby', state: 'draft', local: true, ahead: 2 },
  { name: 'summer-tidy', branch: 'change/summer-tidy', state: 'in-review', local: true, ahead: 1 },
];
vi.mock('../lib/workspace', () => ({ useWorkspace: () => ({ latest: () => ({}), findings: [], changes: CHANGES, currentChange: 'spring-lobby', helper: {}, session: {}, core: {}, fs: {}, config: {}, metamodel: {} }), useCurrentChange: () => CHANGES[0] }));

const LOBBY = 'casino/pages/lobby';
const PROMOTION = 'casino/promotions/winter-reload';
let casino: Repository;
let head: Repository;
let c: Comparison;
let made = '';
let gone = '';
beforeAll(async () => {
  const disk = new NodeFileSystem(fileURLToPath(new URL('../../../fixtures/casino', import.meta.url)));
  const files: Record<string, string> = {};
  const walk = async (dir: string): Promise<void> => {
    for (const it of await disk.list(dir)) {
      const p = dir ? `${dir}/${it.name}` : it.name;
      if (it.kind === 'directory') await walk(p);
      else if (/\.(json|md)$/.test(p)) files[p] = await disk.readText(p);
    }
  };
  await walk('');
  casino = await readRepository(new MemoryFileSystem(files));
  const fs = new MemoryFileSystem(files);
  gone = [...casino.graph.values()].find((e) => e.type === 'FaqItem')!.path;
  const edits: ((d: Draft) => Promise<unknown>)[] = [
    (d) => setField(d, PROMOTION, 'title', 'Winter reload week'),
    (d) => setBody(d, PROMOTION, 'Every Monday and Friday in winter.'),
    async (d) => (made = await createEntry(d, { type: 'Section', title: 'Hello spring', from: { path: LOBBY, relation: 'content' } })),
    (d) => placeLink(d, LOBBY, 'content', 'casino/sections/lobby/offers', 0),
    (d) => deleteEntries(d, gone),
    (d) => removeView(d, 'markets'),
    (d) => writeModel(d, addField(d.g.mm, 'Promotion', 'Featured', 'boolean').mm),
    (d) => writeModel(d, addType(d.g.mm, 'Voucher', 'promotions')!.mm),
  ];
  for (const run of edits) {
    const r = await readRepository(fs);
    await run({ fs, config: r.config, g: new StudioGraph(r.graph, r.metamodel), views: r.views });
  }
  head = await readRepository(fs);
  c = compare(casino, head);
});

const noop = () => undefined;
function draw(part: ReactNode, where: Partial<Address>, how: { chosen?: string | null; frame?: Partial<Frame>; change?: Partial<OpenChange> } = {}): string {
  const at = { ...START, change: 'spring-lobby', ...where };
  const g = new StudioGraph(head.graph, head.metamodel);
  const links = linksOf(g.entries, g.mm);
  const walks = Object.fromEntries(Object.values(head.views).map((v) => [v.name, walkOf(v, g, links)]));
  const session = { g, links, walks, views: head.views, edit: async () => true, editModel: async () => true, undo: async () => undefined, canUndo: false, log: ['Renamed Winter reload to Winter reload week'], state: 'saved', settle: async () => undefined } as StudioSession;
  const change: OpenChange = { name: at.change!, current: true, c, g: at.full ? c.g : around(c, at.level), other: [], error: null, again: noop, ...how.change };
  const ui = { at, go: noop, show: noop, open: noop, mark: noop, build: noop, enter: noop, change, chosen: how.chosen ?? null, frame: { ...FRAME, act: 'changes', ...how.frame }, setFrame: noop, act: noop, fix: noop, fixing: null, setFixing: noop, pop: noop, fresh: null, setFresh: noop, step: null, setStep: noop, findings: new Map() } as Ui;
  return renderToStaticMarkup(createElement(StudioContext.Provider, { value: session }, createElement(UiContext.Provider, { value: ui }, part)));
}
const ids = (kind: (id: string) => boolean) => [...c.signs].filter(([id]) => kind(id));
/** The buttons that say a name, each with its class. */
const classOf = (html: string, name: string) => [...html.matchAll(/<(?:button|tr)[^>]*class="([^"]*)"[^>]*>(.*?)<\/(?:button|tr)>/g)].filter((m) => m[2]!.replace(/<[^>]*>/g, ' ').includes(name)).map((m) => m[1]!);

describe('a change as a document', () => {
  it('has an address of its own, for its content and its model, and is seen in the way that was chosen last', () => {
    for (const a of [{ change: 'spring-lobby' }, { change: 'spring-lobby', full: true, lens: 'graph' as const, on: PROMOTION }, { change: 'a b/c', level: 'model' as const, on: typeNode('Promotion'), beside: 'nest' as const }]) {
      const at = { ...START, ...a };
      expect(parseAddress(new URL(hrefOf(at), 'http://x').searchParams)).toEqual(at);
      expect([actOf(at), isRoot(at)]).toEqual(['changes', true]);
    }
    expect(changeHref('spring-lobby')).toBe('/?change=spring-lobby');
    const one = { ...START, change: 'spring-lobby' };
    expect(new Set([one, { ...one, level: 'model' as const }, { ...one, change: 'summer-tidy' }].map(docOf)).size).toBe(3);
    // Only changes or everything is the same document, seen fuller.
    expect(docOf({ ...one, full: true })).toBe(docOf(one));
    const page = { ...START, path: [LOBBY], lens: 'graph' as const };
    expect(leadTo(page, one, { content: { lens: 'graph', beside: null } }).lens).toBe('graph');
    // Out of it, to where a thing is edited.
    expect({ ...one, ...placeOf(c.is, PROMOTION) }.change).toBeNull();
  });

  it('says beside the drawing how much is shown and what the signs mean', () => {
    const some = draw(createElement(Studio), { lens: 'table' });
    expect(some).toContain('<h1 title="Spring lobby">Spring lobby</h1>');
    expect(some).toMatch(/aria-pressed="true"[^>]*>Only changes</);
    expect(draw(createElement(Studio), { lens: 'table', full: true })).toMatch(/aria-pressed="true"[^>]*>Everything</);
    for (const text of [' added', ' changed', ' removed']) expect(some.slice(some.indexOf('class="tally"'))).toContain(text);
  });

  it('says what is the matter when there is nothing to draw', () => {
    const none = compare(casino, casino);
    expect(draw(createElement(Studio), {}, { change: { c: none, g: around(none, 'content') } })).toContain('Nothing differs from the published version yet');
    const broken = draw(createElement(Studio), {}, { change: { c: null, g: null, error: { text: 'The branch is gone', gone: true } } });
    expect(broken).toContain('The branch is gone');
    expect(broken).not.toContain('Try again');
    expect(draw(createElement(Studio), {}, { change: { c: null, g: null, error: { text: 'No answer', gone: false } } })).toContain('Try again');
  });
});

describe('every difference is marked', () => {
  it('in each way of seeing, with a colour and with a sign, at both levels', () => {
    for (const level of ['content', 'model'] as const) {
      const differ = ids(isOf(level));
      expect(differ.length).toBeGreaterThan(1);
      for (const lens of LENSES[level].filter((l): l is Exclude<Lens, 'graph' | 'nest'> => !['graph', 'nest'].includes(l))) {
        for (const full of [false, true]) {
          const html = draw(createElement(Studio), { level, lens, full });
          for (const [id, sign] of differ) {
            const cls = classOf(html, c.g.look(id).name.replaceAll('&', '&amp;'));
            expect(cls.some((x) => x.includes(`is-${sign}`)), `${lens} ${full}: ${id} is ${sign}, not ${cls.join(' | ')}`).toBe(true);
          }
          expect(html).toContain('class="mk ');
        }
      }
    }
  });

  it('in the boxes: wherever it is drawn, or counted by the box that is shut', () => {
    const marks = marksOf(c);
    for (const level of ['content', 'model'] as const) {
      for (const g of [around(c, level), c.g]) {
        const nesting = new Nesting(g, { level });
        for (const [id] of ids(isOf(level))) expect(nesting.has(id), id).toBe(true);
        // On a small sheet much is shut: each box that is says what differs in it.
        for (const [w, h] of [[900, 700], [300, 240]] as const) {
          const seen = new Set<string>();
          for (const b of boxes(nesting, [], w, h).boxes) {
            if (marks.sign(b.id, b.holder)) seen.add(b.id);
            if (b.state === 'shut') for (const x of differing(nesting, marks, b)) seen.add(x.id);
          }
          for (const [id] of ids(isOf(level))) expect(seen.has(id), `${id} on ${w} × ${h}`).toBe(true);
        }
      }
    }
    // Added to the lobby, it is marked there; taken from a place, it is marked in that one only.
    expect(marks.sign(made, LOBBY)).toBe('added');
    expect(marks.sign(gone)).toBe('removed');
  });

  it('in the graph, also where there are too many to draw them all', () => {
    const g = c.g;
    const net = netOf(g, 'change:spring-lobby', g.all(), 20, (id) => c.signs.has(id));
    expect(net.ids).toHaveLength(20);
    for (const [id] of ids(isOf('content'))) expect(net.ids, id).toContain(id);
    expect(c.tie(LOBBY, made)).toBe('added');
  });
});

describe('the list of what changed', () => {
  it('has each entry, type and view with its sign, and the other changes to look at', () => {
    const html = draw(createElement(Side), {});
    expect([...html.matchAll(/<button type="button" aria-expanded="[^"]*">.*?<\/svg>([^<]*)/g)].map((m) => m[1])).toEqual(['Content', 'Model', 'Views', 'Your edits', 'Other changes']);
    expect([...html.matchAll(/class="row is-(added|changed|removed)/g)]).toHaveLength(c.signs.size);
    expect(html).toContain('Renamed Winter reload to Winter reload week');
    expect(html).toContain('Summer tidy');
    // The edits made here are not of another change.
    const other = draw(createElement(Side), { change: 'summer-tidy' }, { change: { current: false } });
    expect(other).not.toContain('Your edits');
    expect(other).toContain('You only look at this change');
    expect(other).toContain('Yours now');
  });
});

describe('the details of a change', () => {
  it('say what was and what is, and nothing in them can be edited', () => {
    const html = draw(createElement(Details, { open: true }), {}, { chosen: PROMOTION });
    expect(html).toContain('Winter reload<');
    expect(html).toMatch(/<ins>[^<]*week<\/ins>/);
    expect(html).toContain('Open to edit');
    expect(html).not.toMatch(/contenteditable|<input|<select|<textarea|role="switch"/i);
    // Only what is checked out can be opened to be edited, and only what is still there.
    expect(draw(createElement(Details, { open: true }), {}, { chosen: PROMOTION, change: { current: false } })).not.toContain('Open to edit');
    expect(draw(createElement(Details, { open: true }), {}, { chosen: gone })).not.toContain('Open to edit');
  });

  it('show the order of parts: where each one stood and where it stands', () => {
    const html = draw(createElement(Details, { open: true }), {}, { chosen: LOBBY });
    expect(html).toMatch(/Offers.*?\d → \d/);
    expect(html).toContain('Hello spring');
  });

  it('of a type name its fields, of a removed view its filter, and with nothing chosen how much there is', () => {
    const type = draw(createElement(Details, { open: true }), { level: 'model' }, { chosen: typeNode('Promotion') });
    expect(type).toMatch(/Featured/);
    expect(type).toContain('Yes or no');
    expect(draw(createElement(Details, { open: true }), {}, { chosen: 'view:markets' })).toContain('Starts with every market');
    expect(draw(createElement(Details, { open: true }), {})).toContain('Choose anything that is marked');
  });
});
