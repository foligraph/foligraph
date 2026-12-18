/**
 * An entry based on another: its file holds only what differs, and the rest
 * comes from its base. The effective graph, where each entry has all of it,
 * is made here in one step, before the views and the checks read it. What
 * writes files works on the graph as the files say it, never on this one.
 * Pure.
 */
import { ancestorsOf, containmentOf, fieldsOf, fieldWithRole, hasRoom, ownerOf, ownsType, type Based, type ContentEntry, type ContentGraph, type Edge, type FieldValue, type Locked, type Metamodel, type Override, type Taken } from './types.js';

// ---------- as meta.json keeps it ----------

const textOf = (v: unknown): v is string => typeof v === 'string';
const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter(textOf) : []);
const pairs = (v: unknown): Record<string, string> => (isObject(v) ? Object.fromEntries(Object.entries(v).filter((x): x is [string, string] => textOf(x[1]))) : {});

/** What meta.json says of a base; anything that is not of its form is left out, and the schema check reports it. */
export function basedFrom(meta: unknown): Based {
  if (!isObject(meta)) return {};
  return tidyBased({
    ...(textOf(meta.basedOn) ? { basedOn: meta.basedOn } : {}),
    ...(meta.abstract === true ? { abstract: true } : {}),
    ...(isObject(meta.overrides)
      ? { overrides: Object.fromEntries(Object.entries(meta.overrides).map(([r, o]) => [r, isObject(o) ? { hide: texts(o.hide), replace: pairs(o.replace), after: pairs(o.after) } : {}])) }
      : {}),
    ...(isObject(meta.locked)
      ? { locked: { fields: texts(meta.locked.fields), relations: isObject(meta.locked.relations) ? Object.fromEntries(Object.entries(meta.locked.relations).map(([r, list]) => [r, texts(list)])) : {} } }
      : {}),
  });
}

/** Without what says nothing: empty lists and objects. */
export function tidyBased(b: Based): Based {
  const overrides: Record<string, Override> = {};
  for (const name of Object.keys(b.overrides ?? {}).sort()) {
    const o = b.overrides![name]!;
    const out: Override = {
      ...(o.hide?.length ? { hide: o.hide } : {}),
      ...(Object.keys(o.replace ?? {}).length ? { replace: o.replace! } : {}),
      ...(Object.keys(o.after ?? {}).length ? { after: o.after! } : {}),
    };
    if (Object.keys(out).length) overrides[name] = out;
  }
  const relations = Object.fromEntries(Object.entries(b.locked?.relations ?? {}).filter(([, list]) => list.length).sort(([x], [y]) => x.localeCompare(y)));
  const locked: Locked = { ...(b.locked?.fields?.length ? { fields: b.locked.fields } : {}), ...(Object.keys(relations).length ? { relations } : {}) };
  return {
    ...(b.basedOn ? { basedOn: b.basedOn } : {}),
    ...(b.abstract ? { abstract: true } : {}),
    ...(Object.keys(overrides).length ? { overrides } : {}),
    ...(Object.keys(locked).length ? { locked } : {}),
  };
}

/** What an entry says of its base with every path it names changed; null takes what names it out. Undefined: nothing in it changed. */
export function mapBased(b: Based, to: (path: string) => string | null): Based | undefined {
  const list = (paths: string[] | undefined) => (paths ?? []).flatMap((p) => to(p) ?? []);
  const both = (o: Record<string, string> | undefined) => Object.fromEntries(Object.entries(o ?? {}).flatMap(([a, z]) => {
    const [x, y] = [to(a), z === '' ? '' : to(z)];
    return x === null || y === null ? [] : [[x, y]];
  }));
  const base = b.basedOn === undefined ? undefined : (to(b.basedOn) ?? undefined);
  const next: Based = {
    basedOn: base,
    abstract: b.abstract,
    overrides: b.overrides && Object.fromEntries(Object.entries(b.overrides).map(([r, o]) => [r, { hide: list(o.hide), replace: both(o.replace), after: both(o.after) }])),
    locked: b.locked && { ...b.locked, relations: Object.fromEntries(Object.entries(b.locked.relations ?? {}).map(([r, paths]) => [r, list(paths)])) },
  };
  if (JSON.stringify(tidyBased(next)) === JSON.stringify(tidyBased(b))) return undefined;
  const { overrides, locked } = tidyBased(next);
  return { basedOn: base, abstract: b.abstract, overrides, locked };
}

// ---------- the targets of one relation ----------

/** One target of an entry based on another. */
export interface Placed {
  edge: Edge;
  /** The target of the base whose place it has: itself, where it comes from there; null: there is none. */
  stands: string | null;
  /** Said by the entry itself. */
  own: boolean;
}

/** The targets an entry has of a relation: those of its base in their order, without the hidden ones, the replaced ones replaced, and its own where they stand. */
export function mergeEdges(base: Edge[], own: Edge[], over: Override = {}, many: boolean): Placed[] {
  const hidden = new Set(over.hide);
  if (!many) {
    if (own.length) return own.map((edge) => ({ edge, stands: base[0]?.to ?? null, own: true }));
    return base.filter((e) => !hidden.has(e.to)).map((edge) => ({ edge, stands: edge.to, own: false }));
  }
  const mine = new Map(own.map((e) => [e.to, e]));
  const there = new Set(base.map((e) => e.to));
  /** The base's target → the own one in its place, each own one once. */
  const instead = new Map<string, string>();
  for (const [t, o] of Object.entries(over.replace ?? {})) if (there.has(t) && mine.has(o) && ![...instead.values()].includes(o)) instead.set(t, o);
  const placed = new Set(instead.values());
  const rows: { at: string; items: Placed[] }[] = base.map((e) => {
    const other = instead.get(e.to);
    if (other !== undefined) return { at: e.to, items: [{ edge: mine.get(other)!, stands: e.to, own: true }] };
    if (placed.has(e.to)) return { at: e.to, items: [] };
    const same = mine.get(e.to);
    if (same) return { at: e.to, items: [{ edge: same, stands: e.to, own: true }] };
    return { at: e.to, items: hidden.has(e.to) ? [] : [{ edge: e, stands: e.to, own: false }] };
  });
  const [before, after]: [Placed[], Placed[]] = [[], []];
  for (const edge of own) {
    if (placed.has(edge.to) || there.has(edge.to)) continue;
    const at = over.after?.[edge.to];
    const row = at === undefined ? undefined : at === '' ? before : rows.find((r) => r.at === at)?.items;
    (row ?? after).push({ edge, stands: null, own: true });
  }
  return [...before, ...rows.flatMap((r) => r.items), ...after];
}

const sameEdge = (a: Edge, b: Edge) => a.to === b.to && JSON.stringify(Object.entries(a.props ?? {}).sort()) === JSON.stringify(Object.entries(b.props ?? {}).sort());

/** What an entry has to say of a relation for its targets to be `wanted`: the other way round from mergeEdges. What comes from the base stays in the base's order. */
export function splitOff(base: Edge[], wanted: Edge[], over: Override = {}, many: boolean): { own: Edge[]; over: Override } {
  if (!many) {
    const [one] = wanted;
    if (!one) return { own: [], over: { hide: base.map((e) => e.to) } };
    return { own: base[0] && sameEdge(base[0], one) ? [] : wanted, over: {} };
  }
  const at = new Map(base.map((e, i) => [e.to, i]));
  const want = new Set(wanted.map((e) => e.to));
  const replace = Object.fromEntries(Object.entries(over.replace ?? {}).filter(([t, o]) => at.has(t) && want.has(o) && !want.has(t)));
  const standsFor = new Map(Object.entries(replace).map(([t, o]) => [o, t]));
  const place = (to: string) => standsFor.get(to) ?? (at.has(to) ? to : undefined);
  let last = -1;
  for (const e of wanted) {
    const p = place(e.to);
    if (p === undefined) continue;
    if (at.get(p)! < last) throw new Error('What comes from the base stands in the order of the base. Change the order there.');
    last = at.get(p)!;
  }
  const own: Edge[] = [];
  const after: Record<string, string> = {};
  let anchor = '';
  wanted.forEach((e, i) => {
    const p = place(e.to);
    if (p !== undefined) {
      anchor = p;
      if (p !== e.to || !sameEdge(base[at.get(p)!]!, e)) own.push(e);
      return;
    }
    own.push(e);
    if (wanted.slice(i + 1).some((x) => place(x.to) !== undefined)) after[e.to] = anchor;
  });
  const hide = base.map((e) => e.to).filter((t) => !want.has(t) && !(t in replace));
  return { own, over: { hide, replace, after } };
}

// ---------- the base ----------

/** Why an entry takes nothing from the base it names. */
export type BaseProblem = 'missing' | 'type' | 'circle';

/** The entry another is based on; null without one, or with one that it cannot be based on. */
export function baseOf(graph: ContentGraph, mm: Metamodel, path: string): string | null {
  const e = graph.get(path);
  return e?.basedOn && !baseProblem(graph, mm, path) ? e.basedOn : null;
}
export function baseProblem(graph: ContentGraph, mm: Metamodel, path: string): BaseProblem | null {
  const e = graph.get(path);
  if (!e?.basedOn) return null;
  const base = graph.get(e.basedOn);
  if (!base) return 'missing';
  const seen = new Set<string>();
  for (let p: string | undefined = e.basedOn; p && !seen.has(p); p = graph.get(p)?.basedOn) {
    if (p === path) return 'circle';
    seen.add(p);
  }
  return canBase(mm, e.type, base.type) ? null : 'type';
}
/** Whether an entry of a type may be based on one of another: of the same type, or of one it extends. */
export const canBase = (mm: Metamodel, type: string, base: string): boolean => type === base || ancestorsOf(mm, type).includes(base);

/** The entries based on this one, by path; `deep`: also those based on them. */
export function basedOnIt(graph: ContentGraph, path: string, deep = false): string[] {
  const direct = [...graph.values()].filter((e) => e.basedOn === path && e.path !== path).map((e) => e.path).sort();
  if (!deep) return direct;
  const out = new Set(direct);
  for (const p of out) for (const e of graph.values()) if (e.basedOn === p && e.path !== path) out.add(e.path);
  return [...out].sort();
}

/** The fields that are always an entry's own: what names it, and its address. */
export function alwaysOwn(mm: Metamodel, type: string): Set<string> {
  return new Set([fieldWithRole(mm, type, 'title'), fieldWithRole(mm, type, 'slug')].flatMap((f) => f?.name ?? []));
}

/** The targets of a relation that an entry would have from its base: not the parts that belong to the base alone, nor the entry itself. A link to what the base holds leads to what the entry holds in its place. */
export const edgesToTake = (graph: ContentGraph, mm: Metamodel, base: ContentEntry, relation: string, path: string): Edge[] => toTake(graph, mm, base, relation, path).map((x) => x.edge);

/** The same with the target as the base names it. */
function toTake(graph: ContentGraph, mm: Metamodel, base: ContentEntry, relation: string, path: string): { edge: Edge; was: string }[] {
  const r = mm.relations[relation];
  if (!r || r.kind === 'containment') return [];
  return (base.relations[relation] ?? [])
    .map((e) => ({ edge: { ...e, to: inPlace(graph, mm, path, e.to) }, was: e.to }))
    .filter(({ edge }) => {
      if (edge.to === path) return false;
      const owner = r.kind === 'composition' ? ownerOf(graph, mm, edge.to) : null;
      return !owner || owner === path;
    });
}

// ---------- what a base holds ----------

/** The entry that holds this one in place of what its own base holds: a page of a site based on another, based on the page there. Null: it is no such entry, as one based on a prototype there is not, for that does not come along. */
export function standsIn(graph: ContentGraph, mm: Metamodel, path: string): string | null {
  const base = graph.get(path)?.basedOn;
  if (base && graph.get(base)?.abstract) return null;
  const owner = base ? ownerOf(graph, mm, path) : null;
  const theirs = owner && graph.has(base!) ? ownerOf(graph, mm, base!) : null;
  return theirs && graph.get(owner!)!.basedOn === theirs ? owner : null;
}

/** What an entry, or the one it belongs to, has in place of something in the folder of its base: the page of the one site for that of the other. Itself, where there is none. */
function inPlace(graph: ContentGraph, mm: Metamodel, path: string, target: string): string {
  for (let at: string | null = path; at; at = ownerOf(graph, mm, at)) {
    const base = graph.get(at)?.basedOn;
    if (!base || (target !== base && !target.startsWith(`${base}/`))) continue;
    let [mine, theirs] = [at, base];
    while (theirs !== target) {
      theirs = target.split('/').slice(0, theirs.split('/').length + 1).join('/');
      if (graph.get(theirs)?.abstract) return target;
      const next: string | undefined = graph.get(mine)!.children.find((c) => graph.get(c)?.basedOn === theirs);
      if (!next) return target;
      mine = next;
    }
    return mine;
  }
  return target;
}

/**
 * The graph with what entries hold because their bases hold it: a site based
 * on another has its pages, each based on the one there. Such an entry is an
 * `echo`: it has no file until something of it differs. One with a file that
 * is based on what the base holds stands in its place; "hide" under the name
 * of the containment leaves one out. Prototypes are patterns, and stay where
 * they are. First what the base holds, in its order, then the entry's own.
 */
export function laidOut(graph: ContentGraph, mm: Metamodel): ContentGraph {
  const holds = containmentOf(mm)?.name;
  if (!holds || ![...graph.values()].some((e) => e.basedOn && !e.taken)) return graph;
  const out: ContentGraph = new Map(graph);
  const begun = new Set<string>();
  const within = (a: string, b: string) => a === b || a.startsWith(`${b}/`);
  /** Whether something is, or comes from, the entry `root` or what that is in: then taking it in would never end. */
  const turns = (path: string, root: string) => {
    const seen = new Set<string>();
    for (let p: string | undefined = path; p && !seen.has(p); p = out.get(p)?.basedOn) {
      if (within(p, root) || within(root, p)) return true;
      seen.add(p);
    }
    return false;
  };
  /** Sees to it that all a path leads through is there. */
  const lay = (path: string) => {
    const names = path.split('/');
    for (let i = 1; i <= names.length; i++) one(names.slice(0, i).join('/'));
  };
  const one = (path: string) => {
    const e = out.get(path);
    if (!e || begun.has(path)) return;
    begun.add(path);
    if (!e.basedOn) return;
    lay(e.basedOn);
    if (baseOf(out, mm, path)) take(path, path);
  };
  const take = (path: string, root: string) => {
    const [e, base] = [out.get(path)!, out.get(out.get(path)!.basedOn!)!];
    if (within(path, base.path) || within(base.path, path)) return;
    const hidden = new Set(e.overrides?.[holds]?.hide);
    const first: string[] = [];
    for (const c of base.children) {
      const theirs = out.get(c);
      if (!theirs || theirs.abstract || !ownsType(mm, base.type, theirs.type) || !ownsType(mm, e.type, theirs.type)) continue;
      const own = out.get(path)!.children.filter((k) => out.get(k)?.basedOn === c);
      if (own.length) {
        first.push(...own);
        continue;
      }
      const to = `${path}/${c.slice(c.lastIndexOf('/') + 1)}`;
      if (hidden.has(c) || out.has(to) || !hasRoom(out, mm, path, theirs.type) || turns(c, root)) continue;
      out.set(to, { path: to, type: theirs.type, basedOn: c, fields: {}, body: '', relations: {}, children: [], echo: true });
      out.set(path, { ...out.get(path)!, children: [...out.get(path)!.children, to] });
      first.push(to);
      begun.add(to);
      lay(c);
      take(to, root);
    }
    const now = out.get(path)!;
    if (first.length) out.set(path, { ...now, children: [...first, ...now.children.filter((c) => !first.includes(c))] });
  };
  for (const path of graph.keys()) lay(path);
  return out;
}

/** Where everything is once an entry is moved: what is in it, and what others hold because of it. `graph`: as it was, with all that is held. */
export function pathsAfter(graph: ContentGraph, from: string, to: string): (path: string) => string {
  const name = (p: string) => p.slice(p.lastIndexOf('/') + 1);
  const now = (p: string): string => {
    const e = graph.get(p);
    if (e?.echo) return `${now(p.slice(0, p.lastIndexOf('/')))}/${name(now(e.basedOn!))}`;
    return p === from ? to : p.startsWith(`${from}/`) ? to + p.slice(from.length) : p;
  };
  return now;
}

// ---------- the effective graph ----------

const none = (v: FieldValue | undefined) => v === undefined || v === null;

/** Every entry with what comes from its base. The graph itself where no entry has one; one that is effective already stays as it is. */
export function effectiveGraph(files: ContentGraph, mm: Metamodel): ContentGraph {
  if (![...files.values()].some((e) => e.basedOn && !e.taken)) return files;
  const graph = laidOut(files, mm);
  const done = new Map<string, ContentEntry>();
  const whole = (path: string): ContentEntry => {
    const had = done.get(path);
    if (had) return had;
    const e = graph.get(path)!;
    const from = e.taken ? null : baseOf(graph, mm, path);
    const out = from === null ? e : withBase(graph, mm, e, whole(from));
    done.set(path, out);
    return out;
  };
  return new Map([...graph.keys()].map((p) => [p, whole(p)]));
}

function withBase(graph: ContentGraph, mm: Metamodel, e: ContentEntry, base: ContentEntry): ContentEntry {
  const taken: Taken = { fields: {}, relations: {}, locks: locksOf(base) };
  for (const [r, targets] of Object.entries(taken.locks.relations)) taken.locks.relations[r] = Object.fromEntries(Object.entries(targets).map(([t, by]) => [inPlace(graph, mm, e.path, t), by]));
  const fields: Record<string, FieldValue> = Object.fromEntries(Object.entries(e.fields).filter(([, v]) => !none(v)));
  // What stands in place of something the base holds is called as that is.
  const own = standsIn(graph, mm, e.path) ? new Set<string>() : alwaysOwn(mm, e.type);
  for (const f of fieldsOf(mm, e.type)) {
    const v = base.fields[f.name];
    if (own.has(f.name) || none(v) || !none(fields[f.name])) continue;
    fields[f.name] = v!;
    taken.fields[f.name] = base.taken?.fields[f.name] ?? base.path;
  }
  let { body } = e;
  if (!body.trim() && base.body.trim()) {
    body = base.body;
    taken.fields.body = base.taken?.fields.body ?? base.path;
  }
  const relations: Record<string, Edge[]> = { ...e.relations };
  for (const name of Object.keys(base.relations)) {
    const from = toTake(graph, mm, base, name, e.path);
    if (!from.length) continue;
    const was = new Map(from.map((x) => [x.edge.to, x.was]));
    const all = mergeEdges(from.map((x) => x.edge), e.relations[name] ?? [], e.overrides?.[name], !!mm.relations[name]!.many);
    if (all.length) relations[name] = all.map((x) => x.edge);
    else delete relations[name];
    const theirs = all.filter((x) => !x.own);
    if (theirs.length) taken.relations[name] = Object.fromEntries(theirs.map((x) => [x.edge.to, base.taken?.relations[name]?.[was.get(x.edge.to)!] ?? base.path]));
  }
  const held = e.children.filter((c) => graph.get(c)?.echo);
  if (held.length) taken.children = Object.fromEntries(held.map((c) => [c, base.taken?.children?.[graph.get(c)!.basedOn!] ?? base.path]));
  return { ...e, fields, body, relations, taken, reads: [base.path, ...(base.reads ?? [])] };
}

// ---------- locks ----------

type Locks = Taken['locks'];
/** What the entries based on this one may not change: what it locks itself, and what its own base locks. */
export function locksOf(e: ContentEntry): Locks {
  const locks: Locks = { fields: { ...e.taken?.locks.fields }, relations: Object.fromEntries(Object.entries(e.taken?.locks.relations ?? {}).map(([r, x]) => [r, { ...x }])) };
  for (const f of e.locked?.fields ?? []) locks.fields[f] ??= e.path;
  for (const [r, list] of Object.entries(e.locked?.relations ?? {})) for (const t of list) (locks.relations[r] ??= {})[t] ??= e.path;
  return locks;
}

/** Something an entry says of its own though its base locks it. */
export interface Breach {
  /** "body" is the text. */
  field?: string;
  relation?: string;
  /** The target of the base that is locked. */
  to?: string;
  /** The entry that locks it. */
  by: string;
}
/** Where an entry, as its file says it, changes what is locked. */
export function breaches(mm: Metamodel, e: Pick<ContentEntry, 'fields' | 'body' | 'relations' | 'overrides'>, locks: Locks): Breach[] {
  const out: Breach[] = [];
  for (const [field, by] of Object.entries(locks.fields)) if (field === 'body' ? e.body.trim() : !none(e.fields[field])) out.push({ field, by });
  for (const [relation, targets] of Object.entries(locks.relations)) {
    const [own, over] = [e.relations[relation] ?? [], e.overrides?.[relation]];
    for (const [to, by] of Object.entries(targets)) {
      if (over?.hide?.includes(to) || over?.replace?.[to] !== undefined || (mm.relations[relation]?.many ? own.some((x) => x.to === to) : own.length > 0)) out.push({ relation, to, by });
    }
  }
  return out;
}

/** An entry without what it says of its own about one thing that comes from its base: then that shows again. */
export function backToBase<T extends Pick<ContentEntry, 'fields' | 'body' | 'relations'> & Based>(mm: Metamodel, e: T, what: { field: string } | { relation: string; to: string }): T {
  if ('field' in what) {
    if (what.field === 'body') return { ...e, body: '' };
    const { [what.field]: _gone, ...fields } = e.fields;
    return { ...e, fields };
  }
  const { relation, to } = what;
  const over = e.overrides?.[relation] ?? {};
  const instead = over.replace?.[to];
  const many = !!mm.relations[relation]?.many;
  const { [to]: _gone, ...replace } = over.replace ?? {};
  const after = Object.fromEntries(Object.entries(over.after ?? {}).filter(([o]) => o !== to && o !== instead));
  return {
    ...e,
    relations: { ...e.relations, [relation]: many ? (e.relations[relation] ?? []).filter((x) => x.to !== to && x.to !== instead) : [] },
    overrides: { ...e.overrides, [relation]: { ...over, hide: (over.hide ?? []).filter((t) => t !== to), replace, after } },
  };
}

// ---------- what applications get ----------

/** The effective graph without what is only a base, and without what belongs to such an entry. */
export function deliveredGraph(graph: ContentGraph, mm: Metamodel): ContentGraph {
  const all = effectiveGraph(graph, mm);
  if (![...all.values()].some((e) => e.abstract)) return all;
  const out = (path: string): boolean => {
    for (let p: string | null = path; p; p = ownerOf(all, mm, p)) if (all.get(p)?.abstract) return true;
    return false;
  };
  const left = new Set([...all.keys()].filter(out));
  const kept: ContentGraph = new Map();
  for (const e of all.values()) {
    if (left.has(e.path)) continue;
    const gone = [...new Set([...e.children, ...Object.values(e.relations).flatMap((edges) => edges.map((x) => x.to))])].filter((p) => left.has(p));
    if (!gone.length) {
      kept.set(e.path, e);
      continue;
    }
    const relations = Object.fromEntries(Object.entries(e.relations).map(([r, edges]) => [r, edges.filter((x) => !left.has(x.to))]));
    // Once it is more than a base, what leads to it changes too.
    kept.set(e.path, { ...e, relations, children: e.children.filter((c) => !left.has(c)), reads: [...(e.reads ?? []), ...gone] });
  }
  return kept;
}
