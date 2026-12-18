/**
 * What a document is as a typical graph: its nodes, what they are tied to,
 * and one line between any two that are, whatever ties them. Read from the
 * graph, with no type known by name. Pure.
 */
import { refOf, typeNode, type StudioGraph } from './graph';
import { EVERYTHING, isChange, TYPES, viewOf } from './place';

export interface Tied {
  from: string;
  to: string;
  /** What ties them, in words: "parts, opening section". */
  label: string;
  /** One is made of the other. */
  part: boolean;
  /** One is based on the other. */
  base?: true;
  /** The entry that it has this from, which is not in the document. */
  origin?: string;
}
export interface Net {
  /** In the document first, then what is around it. */
  ids: string[];
  /** In the document. */
  inside: Set<string>;
  lines: Tied[];
  /** How many lines end at each. */
  ties: Map<string, number>;
  /** Of these, the ones to be seen before the others, such as what differs in a change. */
  first: Set<string>;
  /** How many of the document are left out, as there are too many to lay out. */
  left: number;
  /** Who holds each of the document that is in one entry alone, drawn or not. */
  holder: Map<string, string>;
  /** The open ones, the outer before what is in them: each has an area around itself and what it holds (the drawn ones of it). */
  areas: Map<string, string[]>;
  /** The folded ones: how many are in each, at any depth. */
  folded: Map<string, number>;
}
/** Which are open or folded against what is usual; 'all': nothing is folded. */
export type Open = Record<string, boolean> | 'all';

/** The layout compares every two nodes: more than this are not drawn. */
export const MOST = 320;
/** Level by level, what is held is open at first as long as there are no more nodes than this. */
const AT_FIRST = 60;

/** A view is what its rules keep, a change is what it is compared with, and everything is everything: nothing is added to them. Anything else is drawn with what it is tied to. */
export const hasAround = (doc: string) => !viewOf(doc) && !isChange(doc) && doc !== EVERYTHING && doc !== TYPES;

/** What a node points at or is made of, each way said once, by the one it begins at. What a type has from the one it extends is said there, and so is what an entry has from its base, unless only the entry is `shown`. */
function* tiesOf(g: StudioGraph, id: string, shown: Set<string>): Generator<Tied> {
  for (const x of g.groups(id)) {
    if (x.key === '<base') yield { from: id, to: x.ids[0]!, label: x.label, part: false, base: true };
    if (x.way === 'in' || x.way === 'types' || x.own === false) continue;
    for (const to of x.ids) {
      if (to === id || refOf(to).kind === 'group') continue;
      const origin = x.way === 'kids' ? null : g.cameFrom(id, x.relation, to);
      if (!origin) yield { from: id, to, label: x.label, part: x.part };
      else if (shown.has(id) && !shown.has(origin)) yield { from: id, to, label: x.label, part: x.part, origin };
    }
  }
}

/** `before`: drawn even where there are too many, and what holds them is open. `document`: what is in the document `doc`. Around it: what the links in it lead to, and what uses what it is about (the page itself, not all that use its layout). */
export function netOf(g: StudioGraph, doc: string, document: string[], most = MOST, before: (id: string) => boolean = () => false, open: Open = 'all'): Net {
  const level = document[0] && refOf(document[0]).kind === 'type' ? 'model' : 'content';
  const all = level === 'model' ? g.types().map(typeNode) : g.all();
  const known = new Set([...all, ...document]);
  const within = new Set(document);
  const ties: Tied[] = [];
  const near = new Map<string, Set<string>>();
  const touch = (a: string, b: string) => (near.get(a) ?? near.set(a, new Set()).get(a)!).add(b);
  for (const id of known) {
    for (const t of tiesOf(g, id, within)) {
      if (!known.has(t.to)) continue;
      ties.push(t);
      touch(t.from, t.to);
      touch(t.to, t.from);
    }
  }
  const many = (id: string) => near.get(id)?.size ?? 0;
  const most1st = (list: string[]) => [...list].sort((a, b) => many(b) - many(a));
  const first = new Set(document.filter(before));

  // ---------- what is in what, and which of it is folded away ----------
  const holder = level === 'content' ? holdersOf(ties, within) : new Map<string, string>();
  const kids = new Map<string, string[]>();
  for (const id of document) if (holder.has(id)) kids.get(holder.get(id)!)?.push(id) ?? kids.set(holder.get(id)!, [id]);
  const isOpen = open === 'all' ? () => true : opening(document, holder, kids, open, first);
  /** The one it is folded into, the outermost; itself when it is drawn. */
  const seen = (id: string): string => {
    let out = id;
    for (let h = holder.get(id); h; h = holder.get(h)) if (!isOpen(h)) out = h;
    return out;
  };

  const visible = document.filter((id) => seen(id) === id);
  const own = visible.length > most ? [...most1st(visible.filter((id) => first.has(id))), ...most1st(visible.filter((id) => !first.has(id)))].slice(0, most) : visible;
  const inside = new Set(own);
  const others = new Set<string>();
  if (hasAround(doc)) {
    const about = (id: string) => id === doc || !within.has(doc);
    for (const t of ties) {
      if (within.has(t.from) && !within.has(t.to)) others.add(t.to);
      if (within.has(t.to) && !within.has(t.from) && about(t.to)) others.add(t.from);
    }
  }
  const ids = [...own, ...most1st([...others]).slice(0, most - own.length)];
  const drawn = new Set(ids);

  // Two that are both around it are not what it is about: the lines between them are left out.
  const lines = joined(ties.flatMap((t) => {
    const [from, to] = [seen(t.from), seen(t.to)];
    return from !== to && drawn.has(from) && drawn.has(to) && (inside.has(from) || inside.has(to)) ? [{ ...t, from, to }] : [];
  }));
  const count = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const t of lines) for (const id of [t.from, t.to]) count.set(id, count.get(id)! + 1);

  const areas = new Map<string, string[]>();
  const folded = new Map<string, number>();
  const size = (id: string): number => (kids.get(id) ?? []).reduce((sum, k) => sum + 1 + size(k), 0);
  const depth = (id: string): number => (holder.has(id) ? 1 + depth(holder.get(id)!) : 0);
  for (const id of own.filter((x) => kids.has(x)).sort((a, b) => depth(a) - depth(b))) {
    const held = isOpen(id) ? kids.get(id)!.filter((k) => drawn.has(k)) : [];
    if (held.length) areas.set(id, held);
    else if (!isOpen(id)) folded.set(id, size(id));
  }
  return { ids, inside, lines, ties: count, first, left: visible.length - own.length, holder, areas, folded };
}

/** One line between any two that are tied, whatever ties them: in the direction one is made of the other. */
function joined(ties: Tied[]): Tied[] {
  const out = new Map<string, { t: Tied; labels: Set<string> }>();
  for (const t of ties) {
    const key = t.from < t.to ? `${t.from}|${t.to}` : `${t.to}|${t.from}`;
    const had = out.get(key);
    if (!had) out.set(key, { t, labels: new Set([t.label]) });
    else {
      if (t.part && !had.t.part) had.t = t;
      had.labels.add(t.label);
    }
  }
  return [...out.values()].map(({ t, labels }) => ({ ...t, label: labels.size > 3 ? `${labels.size} relations` : [...labels].join(', ') }));
}

/** What is a part of one entry and of no other is held by it; what is shared is held by none. */
function holdersOf(ties: Tied[], within: Set<string>): Map<string, string> {
  const of = new Map<string, Set<string>>();
  for (const t of ties) if (t.part) (of.get(t.to) ?? of.set(t.to, new Set()).get(t.to)!).add(t.from);
  // What is drawn as a part of one that has it from its base is not held by that base here.
  for (const t of ties) if (t.origin) of.get(t.to)?.delete(t.origin);
  const out = new Map<string, string>();
  for (const id of within) {
    const [by, more] = [...(of.get(id) ?? [])];
    if (by && !more && within.has(by)) out.set(id, by);
  }
  // Two that are made of each other are in neither.
  for (const id of [...out.keys()]) {
    const way = new Set([id]);
    for (let h = out.get(id); h; h = out.get(h)) {
      if (way.has(h)) {
        out.delete(id);
        break;
      }
      way.add(h);
    }
  }
  return out;
}

/** Level by level they are open, as long as it stays a graph that can be read; so is what holds all the others, and what holds one to be seen first. */
function opening(document: string[], holder: Map<string, string>, kids: Map<string, string[]>, open: Record<string, boolean>, first: Set<string>): (id: string) => boolean {
  const usual = new Set<string>();
  let level = document.filter((id) => !holder.has(id));
  for (let drawn = level.length; level.length; ) {
    const next = level.flatMap((id) => kids.get(id) ?? []);
    drawn += next.length;
    if (level.length > 1 && drawn > AT_FIRST) break;
    for (const id of level) usual.add(id);
    level = next;
  }
  for (const id of first) for (let h = holder.get(id); h; h = holder.get(h)) usual.add(h);
  return (id) => open[id] ?? usual.has(id);
}

/** On the screen: the middle of a disc and its radius, and how much room its name takes below it. */
export interface Seen {
  x: number;
  y: number;
  r: number;
  width: number;
  height: number;
  /** Its name stands to the right of its disc, not below it. */
  beside?: boolean;
}
/** Which names can be read from afar without lying over each other or over another disc: those of the ones with the most ties first. */
export function namesAfar(net: Net, at: (id: string) => Seen): Set<string> {
  const seen = net.ids.map((id) => ({ id, ...at(id) }));
  const rooms = seen.map((p) => ({ id: p.id, x1: p.x - p.r, x2: p.x + p.r, y1: p.y - p.r, y2: p.y + p.r }));
  const out = new Set<string>();
  const rank = (id: string) => net.ties.get(id)! + (net.inside.has(id) ? 1000 : 0) + (net.first.has(id) ? 2000 : 0);
  for (const p of seen.sort((a, b) => rank(b.id) - rank(a.id))) {
    const [left, top] = p.beside ? [p.x + p.r, p.y - p.height / 2] : [p.x - p.width / 2, p.y + p.r];
    const room = { id: p.id, x1: left, x2: left + p.width, y1: top, y2: top + p.height };
    // What is to be seen first is named even over a disc, only not over another name.
    if ((net.first.has(p.id) ? rooms.slice(seen.length) : rooms).some((r) => r.id !== p.id && room.x1 < r.x2 && r.x1 < room.x2 && room.y1 < r.y2 && r.y1 < room.y2)) continue;
    rooms.push(room);
    out.add(p.id);
  }
  return out;
}
