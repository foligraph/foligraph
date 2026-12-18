/**
 * Two versions of the content and its model as one graph: it holds what
 * either of them holds, and each node and each tie that differs has a sign.
 * Every way of seeing draws this graph as it draws any other. What differs
 * in a node is told field by field, link by link. No type is known by name.
 * Pure.
 */
import { expandEnd, linksOf, mapBased, tidyBased, type ContentEntry, type ContentGraph, type ContentType, type Edge, type Field, type FieldValue, type Metamodel, type RelationPair, type RelationType, type Repository, type Rule, type ViewDefinition, type ViewStep } from '@foligraph/core';
import { refOf, StudioGraph, typeNode, type Level } from './graph';
import { countSign } from './model';
import { chainOf, viewNode, viewOf } from './place';
import { moved, runs, type Side } from './sequence';
import { asSteps, ruleWords, stepLabel, stepWalk, viewTitle, walkOf } from './views';
import { human, lower, some } from './words';

export type Sign = 'added' | 'changed' | 'removed';
export const SIGNS: readonly Sign[] = ['added', 'changed', 'removed'];

export type Version = Pick<Repository, 'graph' | 'metamodel' | 'views'> & { config?: Repository['config']; raw?: Repository['raw'] };

const uniq = <T>(list: T[]): T[] => [...new Set(list)];
const parentOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/** The same, whatever order the keys of an object are in. */
export function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = Object.keys(x).filter((k) => x[k] !== undefined);
  return keys.length === Object.keys(y).filter((k) => y[k] !== undefined).length && keys.every((k) => k in y && same(x[k], y[k]));
}

// ---------- the same entry under another path ----------

/** How much of what two entries say and link to is the same: 0 to 1. */
function alike(a: ContentEntry, b: ContentEntry): number {
  const of = (e: ContentEntry): Record<string, unknown> => ({
    ...Object.fromEntries(Object.entries(e.fields).map(([k, v]) => [`field ${k}`, v])),
    ...Object.fromEntries(Object.entries(e.relations).filter(([, x]) => x.length).map(([k, x]) => [`link ${k}`, x.map((y) => y.to)])),
    ...(e.body.trim() ? { text: e.body.trim() } : {}),
  });
  const [x, y] = [of(a), of(b)];
  const keys = uniq([...Object.keys(x), ...Object.keys(y)]);
  return keys.length ? keys.filter((k) => same(x[k], y[k])).length / keys.length : 0;
}

/** Where each entry of the first is kept in the second, for those that are kept elsewhere. */
function moves(was: ContentGraph, is: ContentGraph): Map<string, string> {
  const out = new Map<string, string>();
  const gone = [...was.values()].filter((e) => !is.has(e.path)).sort((a, b) => a.path.split('/').length - b.path.split('/').length);
  const come = new Map([...is.values()].filter((e) => !was.has(e.path)).map((e) => [e.path, e]));
  const take = (a: ContentEntry, b: ContentEntry) => (out.set(a.path, b.path), come.delete(b.path));
  const byType = new Map<string, ContentEntry[]>();
  for (const e of come.values()) byType.set(e.type, [...(byType.get(e.type) ?? []), e]);
  for (const a of gone) {
    const parent = parentOf(a.path);
    // What is in a folder goes with it.
    const along = out.has(parent) ? come.get(`${out.get(parent)}/${nameOf(a.path)}`) : undefined;
    if (along?.type === a.type) {
      take(a, along);
      continue;
    }
    const others = (byType.get(a.type) ?? []).filter((b) => come.has(b.path));
    // Comparing every one with every other is for a few of them, not for an import.
    if (!others.length || others.length * gone.length > 250_000) continue;
    let best: { e: ContentEntry; good: number } | null = null;
    for (const b of others) {
      const much = alike(a, b);
      const called = nameOf(a.path) === nameOf(b.path);
      if (much < (called ? 0.5 : 0.8)) continue;
      const good = much + (called ? 0.5 : 0) + (parentOf(b.path) === (out.get(parent) ?? parent) ? 0.25 : 0);
      if (!best || good > best.good) best = { e: b, good };
    }
    if (best) take(a, best.e);
  }
  return out;
}

/** A graph with its entries under other paths, and every link to them. */
function under(graph: ContentGraph, at: Map<string, string>): ContentGraph {
  if (!at.size) return graph;
  const to = (p: string) => at.get(p) ?? p;
  const out: ContentGraph = new Map();
  for (const e of graph.values()) {
    const relations = Object.fromEntries(Object.entries(e.relations).map(([r, edges]) => [r, edges.map((x) => (at.has(x.to) ? { ...x, to: to(x.to) } : x))]));
    out.set(to(e.path), { ...e, ...mapBased(e, to), path: to(e.path), relations, children: e.children.map(to) });
  }
  return out;
}

/** A view with the entries it names under the paths they have now. */
const viewUnder = (view: ViewDefinition, at: Map<string, string>): ViewDefinition =>
  JSON.parse(JSON.stringify(view), (key, value: unknown) => ((key === 'entry' || key === 'is') && typeof value === 'string' ? (at.get(value) ?? value) : value)) as ViewDefinition;

// ---------- both in one ----------

/** What was, put back where it stood among what is. */
function withGone<T>(was: T[], is: T[], key: (x: T) => string, atEnd = false): T[] {
  const there = new Set(is.map(key));
  const out = [...is];
  was.forEach((x, i) => {
    if (there.has(key(x))) return;
    there.add(key(x));
    if (atEnd) return void out.push(x);
    let before = i - 1;
    let at = -1;
    for (; before >= 0 && at < 0; before--) at = out.findIndex((y) => key(y) === key(was[before]!));
    out.splice(at + 1, 0, x);
  });
  return out;
}

function bothModels(was: Metamodel, is: Metamodel): Metamodel {
  const types: Record<string, ContentType> = { ...is.types };
  for (const [name, t] of Object.entries(was.types)) types[name] ??= t;
  const relations: Record<string, RelationType> = { ...is.relations };
  for (const [name, r] of Object.entries(was.relations)) {
    const now = relations[name];
    if (!now) {
      relations[name] = r;
      continue;
    }
    const gone = r.allow.flatMap((p) =>
      p.from.flatMap((from): RelationPair[] => {
        const to = p.to.filter((t) => !now.allow.some((q) => q.from.includes(from) && q.to.includes(t)));
        return to.length ? [{ from: [from], to }] : [];
      }),
    );
    if (gone.length) relations[name] = { ...now, allow: [...now.allow, ...gone] };
  }
  return { types, relations };
}

function bothContents(was: ContentGraph, is: ContentGraph, mm: Metamodel): ContentGraph {
  const out: ContentGraph = new Map(is);
  for (const [path, old] of was) {
    const now = out.get(path);
    if (!now) {
      out.set(path, old);
      continue;
    }
    const relations: Record<string, Edge[]> = { ...now.relations };
    // Of one target only, the one that is comes first: it is what the entry stands in.
    for (const [r, edges] of Object.entries(old.relations)) relations[r] = withGone(edges, now.relations[r] ?? [], (x) => x.to, !mm.relations[r]?.many);
    out.set(path, { ...now, relations, children: withGone(old.children, now.children, (x) => x) });
  }
  return out;
}

// ---------- what differs ----------

export interface Comparison {
  /** Each version by itself, the first with its entries under the paths they have now. */
  was: StudioGraph;
  is: StudioGraph;
  views: { was: Record<string, ViewDefinition>; is: Record<string, ViewDefinition> };
  /** What either of them holds. */
  g: StudioGraph;
  /** An entry's path, "type:Page" or "view:games" that differs. */
  signs: Map<string, Sign>;
  /** The path an entry had, where it is kept elsewhere now. */
  from: Map<string, string>;
  /** Files that differ in a way no sign tells: numbers that say an order, a link written otherwise. */
  quiet: string[];
  /** The sign of what ties two nodes, whichever of them says it. */
  tie: (a: string, b: string) => Sign | undefined;
}

const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

function tiesOf(g: StudioGraph): Set<string> {
  const out = new Set<string>();
  for (const e of g.entries.values()) {
    for (const edges of Object.values(e.relations)) for (const x of edges) if (g.entries.has(x.to)) out.add(pair(e.path, x.to));
    for (const c of e.children) out.add(pair(e.path, c));
  }
  for (const t of Object.keys(g.mm.types)) {
    const id = typeNode(t);
    for (const x of g.groups(id)) if (x.way === 'out' || x.way === 'kinds') for (const to of x.ids) out.add(pair(id, to));
  }
  return out;
}

/** The ends a relation begins at by the type's own name, or its group's: what a type says itself. */
const ownTargets = (mm: Metamodel, r: RelationType | undefined, type: string): string[] => {
  const group = mm.types[type]?.group;
  return uniq((r?.allow ?? []).filter((p) => p.from.includes(type) || (group && p.from.includes(`@${group}`))).flatMap((p) => p.to));
};
/** The pairs of the containment say how many each on its own. */
const aboutRelation = ({ allow, name: _n, ...rest }: RelationType, type: string) => {
  const counted = rest.kind === 'containment' ? allow.filter((p) => p.from.includes(type) && (p.many === false || p.required)) : [];
  return counted.length ? { ...rest, counts: counted.map((p) => `${p.to.join(', ')} ${countSign({ many: p.many !== false, required: !!p.required })}`).sort() } : rest;
};

/** The relations of which something differs for one type. */
function relationsChanged(c: Pick<Comparison, 'was' | 'is'>, type: string): string[] {
  const [a, b] = [c.was.mm, c.is.mm];
  return uniq([...Object.keys(b.relations), ...Object.keys(a.relations)]).filter((name) => {
    const [was, is] = [ownTargets(a, a.relations[name], type), ownTargets(b, b.relations[name], type)];
    if (!was.length && !is.length) return false;
    return !same([...was].sort(), [...is].sort()) || (was.length > 0 && is.length > 0 && !same(aboutRelation(a.relations[name]!, type), aboutRelation(b.relations[name]!, type)));
  });
}

const aboutType = ({ name: _n, ...rest }: ContentType) => rest;
/** As its file says it: what comes from its base is a change of the base. */
const aboutEntry = (e: ContentEntry) => ({ type: e.type, fields: e.fields, body: e.body, relations: Object.fromEntries(Object.entries(e.relations).filter(([, x]) => x.length)), based: tidyBased(e) });

/** `like`: the graph that is drawn already: colours stay the same. */
export function compare(base: Version, head: Version, like?: StudioGraph): Comparison {
  const at = moves(base.graph, head.graph);
  const from = new Map([...at].map(([a, b]) => [b, a]));
  const is = like && like.own === head.graph && like.mm === head.metamodel ? like : new StudioGraph(head.graph, head.metamodel, { hues: like });
  const was = new StudioGraph(under(base.graph, at), base.metamodel, { hues: is });
  const mm = bothModels(was.mm, is.mm);
  const g = new StudioGraph(bothContents(was.entries, is.entries, mm), mm, { hues: is });
  const signs = new Map<string, Sign>();
  const sides = <T>(id: string, a: T | undefined, b: T | undefined, differs: (a: T, b: T) => boolean) => {
    if (a === undefined ? b !== undefined : b === undefined || differs(a, b)) signs.set(id, a === undefined ? 'added' : b === undefined ? 'removed' : 'changed');
  };
  const part = { was, is, from };
  for (const path of g.entries.keys()) {
    // What is only there because of a base is no change, until it has a file: then it differs from what it was.
    const filed = was.own.has(path) || is.own.has(path);
    const side = (x: StudioGraph) => (filed ? x.laid.get(path) : undefined);
    sides(path, side(was), side(is), (a, b) => !same(aboutEntry(a), aboutEntry(b)) || movedAway(part, path) || moved(a.children, b.children).length > 0);
  }
  // What has no parent has nothing that could tell its place among the others.
  const loose = (x: StudioGraph) => [...x.entries.values()].filter((e) => !parentOf(e.path)).sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity) || a.path.localeCompare(b.path)).map((e) => e.path);
  for (const path of moved(loose(was), loose(is))) if (!signs.has(path)) signs.set(path, 'changed');
  for (const t of Object.keys(mm.types)) sides(typeNode(t), was.mm.types[t], is.mm.types[t], (a, b) => !same(aboutType(a), aboutType(b)) || relationsChanged(part, t).length > 0);
  const views = at.size ? Object.fromEntries(Object.entries(base.views).map(([n, v]) => [n, viewUnder(v, at)])) : base.views;
  for (const v of uniq([...Object.keys(head.views), ...Object.keys(views)])) sides(viewNode(v), views[v], head.views[v], (a, b) => !same(a, b));

  const [before, now] = [tiesOf(was), tiesOf(is)];
  const tie = (a: string, b: string): Sign | undefined => {
    const key = pair(a, b);
    const [x, y] = [before.has(key), now.has(key)];
    return x === y ? undefined : y ? 'added' : 'removed';
  };
  return { was, is, views: { was: views, is: head.views }, g, signs, from, quiet: quietOf(base, head, { signs, from, was, is }), tie };
}

/** Kept in another folder, or under another name, by itself: not taken along by the folder it is in. */
function movedAway(c: Pick<Comparison, 'from'>, path: string): boolean {
  const old = c.from.get(path);
  if (!old) return false;
  const parent = parentOf(path);
  return nameOf(old) !== nameOf(path) || parentOf(old) !== (c.from.get(parent) ?? parent);
}

/** Files that differ though nothing in the drawing has a sign for it. */
function quietOf(base: Version, head: Version, c: Pick<Comparison, 'signs' | 'from' | 'was' | 'is'>): string[] {
  if (!base.raw || !head.raw) return [];
  const out: string[] = [];
  const dir = head.config?.contentDir ?? 'content';
  const old = new Map([...base.raw.metas, ...base.raw.relations].map((x) => [x.file, x.data]));
  const meta = (path: string) => `${dir}/${path}/meta.json`;
  for (const { file, data } of head.raw.metas) {
    const path = file.slice(dir.length + 1, -'/meta.json'.length);
    if (c.signs.has(path) || (c.signs.has(parentOf(path)) && same({ ...(data as object), order: 0 }, { ...(old.get(meta(c.from.get(path) ?? path)) as object), order: 0 }))) continue;
    const was = old.get(meta(c.from.get(path) ?? path));
    if (was !== undefined && !same(was, data)) out.push(file);
  }
  // A link between types that begins at any of them is said by none in particular.
  const now = new Map(head.raw.relations.map((x) => [x.file, x.data]));
  for (const file of uniq([...now.keys(), ...base.raw.relations.map((x) => x.file)])) {
    const name = ((now.get(file) ?? old.get(file)) as RelationType).name;
    const told = Object.keys({ ...c.was.mm.types, ...c.is.mm.types }).some((t) => c.signs.has(typeNode(t)) && relationsChanged(c, t).includes(name));
    if (!told && !same(old.get(file), now.get(file))) out.push(file);
  }
  return out;
}

/** How many of each sign: entries, types, views. */
export function tally(c: Comparison, kind: (id: string) => boolean = () => true): Record<Sign, number> {
  const out: Record<Sign, number> = { added: 0, changed: 0, removed: 0 };
  for (const [id, s] of c.signs) if (kind(id)) out[s]++;
  return out;
}
export const isOf = (level: Level) => (id: string) => !viewOf(id) && (refOf(id).kind === 'type') === (level === 'model');
export const inWords = (n: Record<Sign, number>): string => SIGNS.filter((s) => n[s]).map((s) => `${n[s]} ${s}`).join(', ');

// ---------- only what changed ----------

/** The graph of what changed at a level, with its nearest neighbours and the way to it; the rest is left out. */
export function around(c: Comparison, level: Level): StudioGraph {
  const { g } = c;
  const own = [...c.signs.keys()].filter(isOf(level));
  const keep = new Set<string>(own);
  if (level === 'content') {
    /** With what it is in, so that it does not show up out of nowhere. */
    const whole = (id: string) => chainOf(g, id).forEach((x) => g.entries.has(x) && keep.add(x));
    for (const id of own) {
      whole(id);
      for (const x of g.groups(id)) for (const to of x.ids) (keep.add(to), x.way === 'in' && whole(to));
    }
    const entries: ContentGraph = new Map();
    for (const e of g.entries.values()) if (keep.has(e.path)) entries.set(e.path, { ...e, children: e.children.filter((x) => keep.has(x)) });
    return new StudioGraph(entries, g.mm, { hues: g, counts: g });
  }
  for (const id of own) for (const x of g.groups(id)) for (const to of x.ids) if (refOf(to).kind === 'type') keep.add(to);
  for (const id of keep) for (const x of g.trail(id)) keep.add(x);
  const there = (t: string) => keep.has(typeNode(t));
  const types = Object.fromEntries(Object.entries(g.mm.types).filter(([t]) => there(t)));
  const end = (x: string) => x === '*' || x.startsWith('@') || there(x);
  const relations = Object.fromEntries(
    Object.entries(g.mm.relations).flatMap(([name, r]) => {
      const allow = r.allow.map((p) => ({ ...p, from: p.from.filter(end), to: p.to.filter(end) })).filter((p) => p.from.length && p.to.length && expandEnd({ types, relations: {} }, p.from)?.length !== 0);
      return allow.length ? [[name, { ...r, allow }]] : [];
    }),
  );
  return new StudioGraph(new Map([...g.entries].filter(([, e]) => there(e.type))), { types, relations }, { hues: g, counts: g });
}

// ---------- in detail ----------

export interface FieldChange {
  field: Field;
  label: string;
  was: FieldValue | undefined;
  is: FieldValue | undefined;
}
/** One of a list: there only before, only now, or both. */
export interface Listed {
  id: string;
  sign: Sign | null;
  /** Its place in the list, from 1. */
  was: number | null;
  is: number | null;
  /** Stands elsewhere among the others. */
  moved: boolean;
  /** What is said on the link, where it differs. */
  props: FieldChange[];
}
export interface LinksChange {
  /** The relation's name; "contains": what it holds. */
  key: string;
  label: string;
  list: Listed[];
  /** What the model says of the link itself. */
  about: FieldChange[];
}
export interface Differences {
  sign: Sign | null;
  place: { was: string; is: string } | null;
  fields: FieldChange[];
  text: { was: string; is: string } | null;
  links: LinksChange[];
  /** A type's own fields: those that came, went, moved or say something else. */
  own: { name: string; label: string; sign: Sign | null; about: FieldChange[]; moved: boolean }[];
}

const plain = (name: string, label: string, type: Field['type'] = 'text'): Field => ({ name, label, type }) as Field;
const told = (field: Field, label: string, was: FieldValue | undefined, is: FieldValue | undefined): FieldChange[] => (same(was, is) ? [] : [{ field, label, was, is }]);

function listed(was: string[], is: string[], props: (id: string) => FieldChange[] = () => []): Listed[] {
  const [a, b] = [new Map(was.map((x, i) => [x, i + 1])), new Map(is.map((x, i) => [x, i + 1]))];
  const elsewhere = new Set(moved(was, is));
  return withGone(was, is, (x) => x).map((id) => {
    const said = a.has(id) && b.has(id) ? props(id) : [];
    const sign: Sign | null = !a.has(id) ? 'added' : !b.has(id) ? 'removed' : elsewhere.has(id) || said.length ? 'changed' : null;
    return { id, sign, was: a.get(id) ?? null, is: b.get(id) ?? null, moved: elsewhere.has(id), props: said };
  });
}

/** What an entry locks for those based on it, in words. */
function lockedIn(g: StudioGraph, e: ContentEntry | undefined): string | undefined {
  const fields = (e?.locked?.fields ?? []).map((n) => (n === 'body' ? 'Text' : g.fieldLabel(g.fields(e!.type).find((f) => f.name === n) ?? plain(n, human(n)))));
  return [...fields, ...Object.values(e?.locked?.relations ?? {}).flat().map((p) => g.name(p))].join(', ') || undefined;
}

function entryDifferences(c: Comparison, path: string): Differences {
  const [a, b] = [c.was.entry(path), c.is.entry(path)];
  const type = (b ?? a)!.type;
  const known = new Map([...(a ? c.was.fields(a.type) : []), ...(b ? c.is.fields(b.type) : [])].map((f) => [f.name, f]));
  const names = uniq([...known.keys(), ...Object.keys(a?.fields ?? {}), ...Object.keys(b?.fields ?? {})]);
  const fields = [
    ...(a && b ? told(plain('type', 'Type'), 'Type', c.was.label(a.type), c.is.label(b.type)) : []),
    ...told(plain('basedOn', 'Based on'), 'Based on', a?.basedOn && c.was.name(a.basedOn), b?.basedOn && c.is.name(b.basedOn)),
    ...told(plain('abstract', 'Prototype', 'boolean'), 'Prototype', a?.abstract, b?.abstract),
    ...told(plain('locked', 'Locked'), 'Locked', lockedIn(c.was, a), lockedIn(c.is, b)),
    ...names.flatMap((n) => {
      const f = known.get(n) ?? plain(n, human(n));
      return told(f, c.g.fieldLabel(f), a?.fields[n], b?.fields[n]);
    }),
  ];
  const relation = (n: string) => c.is.mm.relations[n] ?? c.was.mm.relations[n];
  const links = uniq([...c.g.links(type).map((r) => r.name), ...Object.keys(b?.relations ?? {}), ...Object.keys(a?.relations ?? {})]).flatMap((n): LinksChange[] => {
    const [x, y] = [a?.relations[n] ?? [], b?.relations[n] ?? []];
    const r = relation(n);
    const props = (id: string) => {
      const [p, q] = [x.find((e) => e.to === id)?.props ?? {}, y.find((e) => e.to === id)?.props ?? {}];
      return uniq([...Object.keys(p), ...Object.keys(q)]).flatMap((k) => {
        const f = r?.props?.find((z) => z.name === k) ?? plain(k, human(k));
        return told(f, c.g.fieldLabel(f), p[k], q[k]);
      });
    };
    const list = listed(uniq(x.map((e) => e.to)), uniq(y.map((e) => e.to)), props);
    return list.some((l) => l.sign) ? [{ key: n, label: r ? c.g.relationLabel(r) : human(n), list, about: [] }] : [];
  });
  const held = listed(a?.children ?? [], b?.children ?? []);
  if (held.some((l) => l.sign)) links.push({ key: 'contains', label: c.g.groups(path).find((x) => x.way === 'kids')?.label ?? 'Its own', list: held, about: [] });
  const text = (a?.body ?? '') === (b?.body ?? '') ? null : { was: a?.body ?? '', is: b?.body ?? '' };
  return { sign: c.signs.get(path) ?? null, place: a && b && movedAway(c, path) ? { was: c.from.get(path)!, is: path } : null, fields, text, links, own: [] };
}

/** A key of a definition as people read it, in the words of the details. */
const SAYS: Record<string, string> = {
  label: 'Name', description: 'What it is for', extends: 'A kind of', abstract: 'Only a base', group: 'Group', arrange: 'Its parts', slot: 'Place of a page', children: 'May hold',
  type: 'Keeps', required: 'Needed', many: 'A list', options: 'Choices', condition: 'Limits who sees it', role: 'Its part', inverse: 'Read backwards, in the files', inverseLabel: 'Read backwards', kind: 'Kind of link', into: 'Goes into', props: 'Said on the link', counts: 'How many',
};
function about(was: object | undefined, is: object | undefined, mm: Metamodel, leave: string[] = []): FieldChange[] {
  const [a, b] = [(was ?? {}) as Record<string, FieldValue>, (is ?? {}) as Record<string, FieldValue>];
  const value = (k: string, v: FieldValue | undefined): FieldValue | undefined =>
    k === 'extends' && typeof v === 'string' ? mm.types[v]?.label || human(v) : k === 'props' && Array.isArray(v) ? v.map((f) => human(String((f as { label?: string; name: string }).label ?? (f as { name: string }).name))) : v;
  const type = (v: FieldValue | undefined) => (typeof v === 'boolean' ? 'boolean' : 'text');
  return uniq([...Object.keys(b), ...Object.keys(a)])
    .filter((k) => k !== 'name' && !leave.includes(k))
    .flatMap((k) => {
      const out = told(plain(k, SAYS[k] ?? human(k), type(b[k] ?? a[k])), SAYS[k] ?? human(k), value(k, a[k]), value(k, b[k]));
      // Two types of one name, or a field of a link that says something else: it differs all the same.
      return out.length || same(a[k], b[k]) ? out : told(plain(k, SAYS[k] ?? human(k), 'json'), SAYS[k] ?? human(k), a[k], b[k]);
    });
}

function typeDifferences(c: Comparison, type: string): Differences {
  const [a, b] = [c.was.mm.types[type], c.is.mm.types[type]];
  const [x, y] = [a?.fields ?? [], b?.fields ?? []];
  const order = listed(x.map((f) => f.name), y.map((f) => f.name));
  const own = order.flatMap((l) => {
    const [f, n] = [x.find((z) => z.name === l.id), y.find((z) => z.name === l.id)];
    const says = f && n ? about(f, n, c.g.mm) : [];
    const sign = l.sign ?? (says.length ? 'changed' : null);
    return sign ? [{ name: l.id, label: c.g.fieldLabel((n ?? f)!), sign, about: f && n ? says : about(f, n, c.g.mm, ['label']), moved: l.moved }] : [];
  });
  const node = (end: string) => (end.startsWith('@') ? `group:${end.slice(1)}` : end === '*' ? '*' : typeNode(end));
  const links = relationsChanged(c, type).map((name): LinksChange => {
    const [p, q] = [a && c.was.mm.relations[name], b && c.is.mm.relations[name]];
    const list = listed(a ? ownTargets(c.was.mm, p, type).map(node) : [], b ? ownTargets(c.is.mm, q, type).map(node) : []).map((l) => (l.moved ? { ...l, moved: false, sign: null } : l));
    const r = (q ?? p)!;
    return { key: name, label: c.g.relationLabel(r), list, about: p && q ? about(aboutRelation(p, type), aboutRelation(q, type), c.g.mm) : [] };
  });
  return { sign: c.signs.get(typeNode(type)) ?? null, place: null, fields: about(a, b, c.g.mm, ['fields']), text: null, links, own };
}

export function differences(c: Comparison, id: string): Differences {
  const ref = refOf(id);
  if (ref.kind === 'type') return typeDifferences(c, ref.name);
  if (ref.kind === 'entry' && c.g.entries.has(ref.path)) return entryDifferences(c, ref.path);
  return { sign: null, place: null, fields: [], text: null, links: [], own: [] };
}

/** What differs in a node, in a few words: "Name, Text, Sections". */
export function inShort(d: Differences): string {
  if (d.sign === 'added') return 'New';
  if (d.sign === 'removed') return 'Removed';
  return some(uniq([...(d.place ? ['Its place'] : []), ...d.fields.map((f) => f.label), ...d.own.map((f) => f.label), ...(d.text ? ['Text'] : []), ...d.links.map((l) => l.label)]), 3) || (d.sign ? 'Its place among the others' : '');
}

// ---------- a view ----------

/** A view read aloud, one line for its start, each rule and each step. */
function linesOf(g: StudioGraph, stored: ViewDefinition): string[] {
  const view = asSteps(stored, g);
  const walk = walkOf(view, g);
  const { root } = view;
  const out = [`Starts with ${'type' in root ? `every ${lower(g.label(root.type))}` : g.name(root.entry)}`];
  const read = (part: { where?: Rule[]; fields?: string[]; follow?: ViewStep[] }, at: number[]) => {
    const deep = '  '.repeat(at.length);
    const ids = stepWalk(walk, at).reached;
    for (const r of part.where ?? []) {
      const w = ruleWords(g, r, ids);
      out.push(`${deep}  only where ${lower(w.what)} ${w.how} ${w.value}`);
    }
    if (part.fields) out.push(`${deep}  with ${part.fields.map((f) => lower(human(f))).join(', ') || 'no field'}`);
    (part.follow ?? []).forEach((s, i) => {
      out.push(`${deep}  then ${stepLabel(g, s)}`);
      read(s, [...at, i]);
    });
  };
  read(view, []);
  for (const [name, v] of Object.entries(view.variants ?? {})) out.push(`Smaller version ${name}: ${[v.fields && `with ${v.fields.map((f) => lower(human(f))).join(', ')}`, v.relations && `follows ${v.relations.map((r) => lower(stepLabel(g, { relation: r }))).join(', ') || 'nothing'}`].filter(Boolean).join('; ') || 'all of it'}`);
  for (const f of view.fragments ?? []) out.push(`Also sent in pieces, ${f.by === 'subtree' ? 'one by one' : f.by === 'depth' ? 'level by level' : 'by groups of fields'}`);
  return out;
}

export interface ViewChange {
  sign: Sign | null;
  about: FieldChange[];
  lines: { side: Side; text: string }[];
  /** The entries it comes to now and did not before, and the other way round. */
  gains: string[];
  loses: string[];
}
export function viewDifferences(c: Comparison, name: string): ViewChange {
  const [a, b] = [c.views.was[name], c.views.is[name]];
  const reach = (g: StudioGraph, v: ViewDefinition | undefined) => (v ? [...walkOf(v, g, linksOf(g.delivered, g.mm)).entries].filter((p) => !g.files(g.entry(p)!.type)) : []);
  const [before, now] = [reach(c.was, a), reach(c.is, b)];
  const [x, y] = [new Set(before), new Set(now)];
  const title = plain('title', 'Name');
  return {
    sign: c.signs.get(viewNode(name)) ?? null,
    about: [...(a && b ? told(title, 'Name', viewTitle(a), viewTitle(b)) : []), ...told(plain('description', 'What it is for', 'text'), 'What it is for', a?.description, b?.description)],
    lines: runs(a ? linesOf(c.was, a) : [], b ? linesOf(c.is, b) : []).flatMap((r) => r.items.map((text) => ({ side: r.side, text }))),
    gains: now.filter((p) => !x.has(p)),
    loses: before.filter((p) => !y.has(p)),
  };
}

/** What differs in a view but is not in any of its lines: told, not shown. */
export const onlyInside = (v: ViewChange): boolean => v.sign === 'changed' && !v.about.length && v.lines.every((l) => l.side === 'same');
