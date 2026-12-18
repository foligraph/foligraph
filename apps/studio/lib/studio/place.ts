/**
 * Where things are in the Studio: which document a node is shown in, the
 * way to it in the list on the left, and what a document holds. Read from
 * the graph, with no type known by name. Pure.
 */
import { livesInOwner, ownerOf, ownsType, type ViewWalk } from '@foligraph/core';
import { FIRST, START, type Address, type Lens, type Modes } from './address';
import { isShared } from './create';
import { sharers } from './edits';
import { groupNode, libraryNode, refOf, typeNode, type NodeGroup, type StudioGraph } from './graph';
import { isWithin } from './parts';
import { lower } from './words';

const uniq = <T>(list: T[]): T[] => [...new Set(list)];

/** The ids of what is neither an entry nor a type, where one text has to name it. */
export const viewNode = (name: string) => `view:${name}`;
export const viewOf = (id: string): string | null => (id.startsWith('view:') ? id.slice(5) : null);
/** A change as the document, its content or its model. */
export const isChange = (doc: string) => doc.startsWith('change:');
export const EVERYTHING = 'everything';
export const TYPES = 'types';

/** The document an address shows, as one id: "view:games", "everything", "types", "group:widgets", an entry's path, "all:Game". */
export function docOf(at: Address): string {
  // Its content and its model are two documents: each is left and found again by itself.
  if (at.change) return `change:${at.change}${at.level === 'model' ? ':model' : ''}`;
  if (at.level === 'model') return at.view ? groupNode(at.view) : TYPES;
  if (at.view) return viewNode(at.view);
  return at.all ? EVERYTHING : (at.path.at(-1) ?? '');
}
export type Act = 'content' | 'views' | 'model' | 'changes';
/** The place at the left edge a document is listed in. */
export const actOf = (at: Address): Act => (at.change ? 'changes' : at.level === 'model' ? 'model' : at.view || at.all ? 'views' : 'content');
/** Documents that hold others without being one of them: gone into box by box. */
export const isRoot = (at: Address) => at.level === 'model' || !!at.view || at.all || !!at.change;

/** The graph the model is built on is shown: what is chosen is edited there, and the details have nothing to add. In a change it is only looked at. */
export const onModelGraph = (at: Address) => at.level === 'model' && !at.change && (at.lens === 'graph' || at.beside === 'graph');

const isEntry = (g: StudioGraph, id: string) => refOf(id).kind === 'entry' && g.entries.has(id);
/** Built of the others, and a part of none. */
export const isTop = (g: StudioGraph, p: string) => isEntry(g, p) && !g.prototype(p) && g.tops.includes(g.entry(p)!.type) && !g.wholes(p).length;

/** Shown on its own: a site, a page, a layout, the shelf of a kind. The rest is shown in one of these. */
export const isDoc = (g: StudioGraph, id: string) => !isEntry(g, id) || isTop(g, id) || g.prototype(id) || g.arranges(g.entry(id)!.type);

/** What a node holds, in the list on the left. */
export function kidsOf(g: StudioGraph, id: string): string[] {
  const ref = refOf(id);
  if (ref.kind === 'group') return g.groups(id).flatMap((x) => x.ids);
  if (ref.kind === 'type') return g.groups(id).filter((x) => x.way === 'kinds').flatMap((x) => x.ids);
  return uniq(g.groups(id).filter((x) => x.part && x.way !== 'in').flatMap((x) => x.ids));
}

/** The way to a node from where the list begins: the site it is on, or its shelf. */
export function chainOf(g: StudioGraph, id: string): string[] {
  if (refOf(id).kind === 'library') return [id];
  if (!isEntry(g, id)) {
    const group = refOf(id).kind === 'type' && g.mm.types[id.slice(5)]?.group;
    return group ? [groupNode(group), id] : [id];
  }
  const way = g.trail(id);
  // A prototype has a list of its own.
  const pattern = way.findIndex((x) => isEntry(g, x) && g.prototype(x));
  if (pattern >= 0) return way.slice(pattern);
  const first = way[0]!;
  if (!isEntry(g, first) || isTop(g, first)) return way;
  const top = g.wholes(first).find((p) => isTop(g, p));
  return [top ?? libraryNode(g.rootOf(g.entry(first)!.type)), ...way];
}

/** Where a node is shown: the nearest document on the way to it, and the node chosen there. */
export function placeOf(g: StudioGraph, id: string, { chain, alone }: { chain?: string[]; alone?: boolean } = {}): Pick<Address, 'level' | 'view' | 'all' | 'change' | 'path' | 'on'> {
  const ref = refOf(id);
  const base = { level: 'content' as const, view: null, all: false, change: null, path: [], on: null };
  if (ref.kind === 'group') return { ...base, level: 'model', view: ref.name };
  if (ref.kind === 'type') return { ...base, level: 'model', on: id };
  const way = chain ?? chainOf(g, id);
  if (alone) return { ...base, path: way, on: id };
  let last = Math.max(0, way.map((x) => isDoc(g, x)).lastIndexOf(true));
  // A shelf shows what stands on it, not what is in that: an item is shown in its menu.
  if (last < way.length - 2 && refOf(way[last]!).kind === 'library') last++;
  return { ...base, path: way.slice(0, last + 1), on: id };
}

/** What is open when nothing was asked for: what is built of most, else the first shelf with something on it, or the first of all. With no type there is only the model to begin with. */
export function homeOf(g: StudioGraph): Address {
  const [first] = g.all().filter((p) => isTop(g, p)).sort((a, b) => kidsOf(g, b).length - kidsOf(g, a).length);
  if (first) return { ...START, path: [first], on: first };
  const shelves = roots(g).flatMap((r) => r.ids);
  const filled = (id: string) => {
    const ref = refOf(id);
    return ref.kind === 'library' && g.of(ref.name).length > 0;
  };
  const shelf = shelves.find(filled) ?? shelves[0];
  return shelf ? { ...START, path: [shelf] } : { ...START, level: 'model' };
}

/** Entries of one kind are first seen as pictures where they have any, else as a table; anything else as it is nested. */
export function firstLens(g: StudioGraph, at: Address): Lens {
  const ref = refOf(docOf(at));
  if (at.level !== 'content' || ref.kind !== 'library') return FIRST[at.level];
  return g.of(ref.name).some((p) => g.look(p).picture) ? 'gallery' : 'table';
}

/** Where `to` leads from `now`: another document is seen in the way the person last chose, for the content or for the model. Null: in the way `to` says. */
export function leadTo(now: Address, to: Partial<Address>, modes: Modes | null): Address {
  const next = { ...now, ...to };
  if (!modes || docOf(next) === docOf(now)) return next;
  return { ...next, ...(modes[next.level] ?? (next.level === now.level ? {} : { lens: FIRST[next.level], beside: null })) };
}

/** Everything in a document. */
export function idsIn(g: StudioGraph, at: Address, walk: ViewWalk | null): string[] {
  if (at.level === 'model') return at.view ? kidsOf(g, groupNode(at.view)) : g.types().map(typeNode);
  if (at.view) return walk ? [...walk.entries].filter((p) => g.entries.has(p) && !g.files(g.entry(p)!.type)) : [];
  if (at.all || at.change) return g.all();
  const doc = at.path.at(-1);
  if (!doc) return [];
  const ref = refOf(doc);
  if (ref.kind === 'library') return g.of(ref.name);
  const out = new Set([doc]);
  for (const p of out) for (const k of kidsOf(g, p)) out.add(k);
  return [...out];
}

/** The entries on a shelf in the list on the left: what belongs to one entry is listed in that one only, and a prototype among the prototypes. */
const shelved = (g: StudioGraph, p: string) => !isEntry(g, p) || (ownerOf(g.entries, g.mm, p) === null && !g.prototype(p));
export const onShelf = (g: StudioGraph, type: string): string[] => g.of(type).filter((p) => shelved(g, p));
/** What a node holds in the list on the left. */
export function listedIn(g: StudioGraph, id: string): string[] {
  const ref = refOf(id);
  return ref.kind === 'library' ? kidsOf(g, id).filter((p) => shelved(g, p)) : kidsOf(g, id);
}

/**
 * The lists the content begins with: what is built, under its own name, the
 * prototypes others are based on, then
 * a shelf for each kind of the rest, by the groups of the model. Without a
 * group, those that may be a part of several are the shared ones. What lives
 * only in an entry has no shelf: it is listed there.
 */
export function roots(g: StudioGraph): { key: string; label: string | null; ids: string[] }[] {
  const starts = g.starts().filter((s) => g.mm.types[s.key]);
  const tops = uniq(g.tops.map((t) => g.rootOf(t)));
  const built = starts.filter((s) => tops.includes(s.key)).map((s) => ({ key: s.key, label: s.label, ids: s.ids.filter((p) => isTop(g, p)) })).filter((s) => s.ids.length);
  const patterns = g.all().filter((p) => g.prototype(p)).sort((a, b) => g.name(a).localeCompare(g.name(b)));
  // What is built, but not yet: its shelf, to begin there.
  const none = tops.filter((t) => !built.some((s) => s.key === t) && !onShelf(g, t).length && g.concrete(t).length);
  const shelf = (t: string) => onShelf(g, t).length > 0 || (!g.of(t).length && g.concrete(t).some((x) => !livesInOwner(g.mm, x)));
  const listed = starts.filter((s) => !tops.includes(s.key)).map((s) => s.key);
  const rest = uniq([...listed, ...g.types().map((t) => g.rootOf(t))]).filter((t) => !built.some((s) => s.key === t) && !none.includes(t) && (listed.includes(t) || g.concrete(t).length) && shelf(t));
  const shelves = g.byGroup(rest).flatMap((x) => {
    if (x.label || !(built.length || none.length)) return [{ key: x.key, label: x.label, ids: x.types.map(libraryNode) }];
    const shared = x.types.filter((t) => g.concrete(t).some((c) => isShared(g.mm, c)));
    const other = x.types.filter((t) => !shared.includes(t));
    return [
      { key: 'shared', label: 'Shared', ids: shared.map(libraryNode) },
      { key: 'other', label: 'Other', ids: other.map(libraryNode) },
    ].filter((y) => y.ids.length);
  });
  return [...built, ...(none.length ? [{ key: 'none', label: null, ids: none.map(libraryNode) }] : []), ...(patterns.length ? [{ key: 'prototypes', label: 'Prototypes', ids: patterns }] : []), ...shelves];
}

/** The types a new entry may be of, each kind of each type: first what is built, then the rest. */
export function newTypes(g: StudioGraph): string[] {
  const bases = g.types().filter((t) => !g.mm.types[t]!.extends);
  return uniq([...g.listed(), ...bases].flatMap((t) => g.concrete(t)));
}

/** What can be made where the person is. `owner`: in that entry, by these groups; null: on its own, of these types. */
export type Level = { owner: string; groups: NodeGroup[] } | { owner: null; groups: []; can: string[] };
/**
 * The level that is chosen: the chosen entry where it can have parts, else
 * the nearest one it stands in that can, else the shelf it is on, with the
 * kinds of that shelf. With nothing chosen, what may stand on its own.
 */
export function levelOf(g: StudioGraph, at: Address): Level {
  const doc = at.path.at(-1);
  const on = at.on && g.has(at.on) ? at.on : null;
  const down = on && doc ? wayTo(g, [doc], on) : [];
  const way = !on ? at.path : down.length ? [...at.path.slice(0, -1), ...down] : g.trail(on);
  for (const id of [...way].reverse()) {
    const ref = refOf(id);
    if (ref.kind === 'library') return { owner: null, groups: [], can: g.concrete(ref.name) };
    if (ref.kind !== 'entry' || !g.entries.has(id)) continue;
    const groups = g.groups(id).filter((x) => x.part && (x.way === 'out' || x.way === 'kids') && x.can.length > 0 && (x.many || !x.ids.length));
    if (groups.length) return { owner: id, groups };
  }
  // A part that has none, shown in nothing: others of its kind.
  if (on && g.entries.has(on)) return { owner: null, groups: [], can: g.concrete(g.rootOf(g.entry(on)!.type)) };
  return { owner: null, groups: [], can: newTypes(g).filter((t) => !livesInOwner(g.mm, t)) };
}

/** What the button that adds says: what the new thing goes to, or, where it goes to nothing, what can be made. `title`: the name it is to have. */
export function addsTo(g: StudioGraph, at: Address, title = ''): string {
  const named = title && ` “${title}”`;
  const to = (id: string) => `Add${named} to ${g.look(id).name}`;
  if (at.level === 'model') {
    const type = chosenType(g, at);
    return type ? to(typeNode(type)) : `New type${named}`;
  }
  const level = levelOf(g, at);
  if (level.owner !== null) return to(level.owner);
  const [kind, other] = uniq(level.can.map((t) => g.rootOf(t)));
  return `New ${kind && !other ? lower(g.label(kind)) : 'entry'}${named}`;
}
/** The type that is chosen in the model. */
export function chosenType(g: StudioGraph, at: Address): string | null {
  const id = at.level === 'model' ? (at.on ?? at.path.at(-1)) : undefined;
  const ref = id ? refOf(id) : null;
  return ref?.kind === 'type' && g.mm.types[ref.name] ? ref.name : null;
}

/** An entry that is there already and can be attached. `of`: the one it belongs to now. `how`: by a link, shared with that one, or moved in to be its own. */
export interface Attachable {
  path: string;
  how: 'link' | 'share' | 'move';
  of: string | null;
}
/** What exists and can go into a group of an entry: never the entry itself, what it is in, or what is there. */
export function attachable(g: StudioGraph, owner: string, group: NodeGroup): Attachable[] {
  if (!g.entries.has(owner) || (group.way !== 'out' && group.way !== 'kids')) return [];
  const { mm, entries } = g;
  // What one of its own stands in place of is brought back there, not put beside it.
  const replaced = group.relation ? (g.entry(owner)!.overrides?.[group.relation]?.replace ?? {}) : {};
  const all = uniq(group.can.flatMap((t) => g.of(t, false))).filter((p) => p !== owner && !group.ids.includes(p) && !(g.base(owner) && p in replaced));
  if (group.way === 'out') {
    return all
      .filter((p) => !(group.part && isWithin(entries, mm, p, owner)))
      .map((path) => {
        // What belongs to another is taken out of it, so that both have it.
        const of = group.part ? ownerOf(entries, mm, path) : null;
        return { path, how: of && of !== owner ? 'share' : 'link', of };
      });
  }
  // What can be linked as a part stays where it is, and others may have it too; only the rest is moved in.
  const linked = g.groups(owner).filter((x) => x.way === 'out' && x.part).flatMap((x) => x.can);
  // What it has from its base is not taken away from that one.
  const given = g.given(owner, g.holding()?.name ?? '');
  return all
    .filter((p) => !given.includes(p) && !linked.includes(g.entry(p)!.type) && ownsType(mm, g.entry(owner)!.type, g.entry(p)!.type))
    .filter((p) => !owner.startsWith(`${p}/`) && sharers(g, p).every((x) => x === owner))
    .map((path) => ({ path, how: 'move', of: ownerOf(entries, mm, path) }));
}

/** The shortest way down to a node from any of these, itself the last one; []: it is in none of them. */
export function wayTo(g: StudioGraph, from: string[], id: string): string[] {
  const over = new Map<string, string | null>(from.map((x) => [x, null]));
  for (const x of over.keys()) {
    if (x === id) break;
    for (const k of refOf(x).kind === 'entry' ? g.groups(x).filter((y) => y.way !== 'in').sort((a, b) => Number(b.part) - Number(a.part)).flatMap((y) => y.ids) : kidsOf(g, x)) if (!over.has(k)) over.set(k, x);
  }
  if (!over.has(id)) return [];
  const way: string[] = [];
  for (let x: string | null | undefined = id; x; x = over.get(x)) way.unshift(x);
  return way;
}

/** A step of the way down to a node: from an entry, by a relation (null: it holds it), to another. */
export interface Step {
  owner: string;
  relation: string | null;
  part: string;
}
/**
 * What the open document has from its base, on the way down to a node: from
 * the first step that is not its own. `owner`: the entry that has it from
 * its base, `source` the one it has it from. Changed only in the document,
 * each step below `owner` becomes an entry of its own.
 */
export interface FromBase {
  owner: string;
  source: string;
  steps: Step[];
}
/** `chosen`: the way down to it that the person chose it by, where it is drawn more than once. */
export function fromBase(g: StudioGraph, at: Address, id: string, chosen?: string[]): FromBase | null {
  if (at.level !== 'content' || at.change || at.view || at.all || !g.entries.has(id)) return null;
  const doc = docOf(at);
  const down = g.entries.has(doc) ? wayTo(g, [doc], id) : [];
  const way = chosen?.at(-1) === id ? chosen : down.length ? [...at.path.slice(0, -1), ...down] : at.path.slice(0, at.path.indexOf(id) + 1);
  const steps: (Step & { taken: string | null })[] = [];
  for (let i = 0; i + 1 < way.length; i++) {
    const [owner, part] = [way[i]!, way[i + 1]!];
    if (!g.entries.has(owner) || !g.entries.has(part)) continue;
    if (g.entry(owner)!.children.includes(part)) {
      steps.push({ owner, relation: null, part, taken: g.echo(part) ? g.base(owner) : null });
      continue;
    }
    const relation = g.groups(owner).find((x) => x.way === 'out' && x.relation && x.ids.includes(part))?.relation;
    if (relation) steps.push({ owner, relation, part, taken: g.cameFrom(owner, relation, part) });
  }
  const first = steps.findIndex((s) => s.taken);
  if (first < 0) return null;
  return { owner: steps[first]!.owner, source: steps[first]!.taken!, steps: steps.slice(first).map(({ taken: _, ...s }) => s) };
}
/** The entry a change of `id` is made in where it is to be made in the base: itself, or for one it only holds because its base does, that one. */
export function inTheBase(g: StudioGraph, id: string): string {
  let at = id;
  for (let n = 0; g.echo(at) && g.base(at) && n < 50; n++) at = g.base(at)!;
  return at;
}
