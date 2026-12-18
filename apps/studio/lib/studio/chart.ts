/**
 * The model as a graph that is built: types as cards that list their
 * attributes, the types of a group in one area that folds into a node, the
 * relations as named lines. Where all of it stands comes from what leads to
 * what, from left to right, and from where the person put it; nothing ever
 * covers anything else. Pure.
 */
import type { Field } from '@foligraph/core';
import { groupNode, refOf, typeNode, type StudioGraph } from './graph';
import { countOf, countSign } from './model';
import { pathOf, routes } from './route';
import { human, lower } from './words';

export interface Point {
  x: number;
  y: number;
}
export interface Rect extends Point {
  w: number;
  h: number;
}

export const CARD = { width: 216, head: 46, row: 26, foot: 32, pad: 4 };
/** Between two cards beside each other (more where a name stands on the line), and under each other. */
const APART = { x: 64, y: 30 };
/** Between two areas. */
const BETWEEN = { x: 150, y: 70 };
/** Between the open ones and the folded ones beside them: their names stand on the lines there. */
const SIDE = 200;
/** Around the cards of an area, with its name above them. */
const EDGE = { side: 18, top: 36 };
/** What is left free where one had to make room. */
const FREE = 24;

/** A line of a card: an attribute, how many it has from the type it extends, or a relation that leads to no other card. */
export type Row = { kind: 'field'; field: Field } | { kind: 'base'; from: string; n: number } | { kind: 'link'; tie: string; text: string };

export interface Card extends Rect {
  id: string;
  type: string;
  group: string | null;
  open: boolean;
  rows: Row[];
}
/** The types of a group: an area around their cards, or one node. */
export interface Area extends Rect {
  id: string;
  name: string;
  types: string[];
  open: boolean;
  /** What every type of the group may lead to within it. */
  links: { tie: string; text: string }[];
}
/** A relation between two ends as the model says them: of a type, or of a group. */
export interface Join {
  key: string;
  /** Null: one is a kind of the other. */
  relation: string | null;
  from: string;
  to: string;
}
export interface Wire {
  key: string;
  joins: Join[];
  from: string;
  to: string;
  text: string;
  /** Its name has no free place: it is written only when the line is pointed at, or an end of it is chosen. */
  quiet: boolean;
  /** "many", "one". */
  how: string;
  title: string;
  kind: 'part' | 'link' | 'kind';
  d: string;
  tip: string;
  at: Point;
}
export interface Chart {
  /** Whether cards list their attributes unless they are shut. */
  rows: boolean;
  cards: Card[];
  areas: Area[];
  wires: Wire[];
  /** All that is drawn, with the lines and their names. */
  room: Rect;
}

/** How a person left it. Cards stand by the corner of their area, so that they move with it. */
export interface Put {
  /** The last one moved comes last, and stays where it is when others have to make room. */
  at: Record<string, [number, number]>;
  /** Groups that are open or folded against what is usual. */
  groups: Record<string, boolean>;
  /** Whether all cards list their attributes; null: where there are few. */
  rows: boolean | null;
  /** Cards that are shut, or are not, against that. */
  shut: Record<string, boolean>;
}
export const NOTHING_PUT: Put = { at: {}, groups: {}, rows: null, shut: {} };

/** Above this many types only what the sites are built of is open at first. */
const ALL_OPEN = 24;
/** With more cards than this, only the chosen one lists its attributes at first: names are read before details. */
const FEW_CARDS = 10;

const uniq = <T>(list: T[]): T[] => [...new Set(list)];
const groupOf = (g: StudioGraph, type: string) => g.mm.types[type]?.group || null;

/** The relations of the model, each pair of ends by itself. */
export function joinsOf(g: StudioGraph): Join[] {
  const drawn = (end: string) => end === '*' || end.startsWith('@') || (!!g.mm.types[end] && !g.files(end));
  const out: Join[] = [];
  for (const r of Object.values(g.mm.relations)) {
    for (const from of uniq(r.allow.flatMap((p) => p.from))) {
      if (from === '*' || !drawn(from)) continue;
      for (const to of uniq(r.allow.filter((p) => p.from.includes(from)).flatMap((p) => p.to))) if (drawn(to)) out.push({ key: `${r.name}|${from}|${to}`, relation: r.name, from, to });
    }
  }
  for (const t of g.types()) {
    const base = g.mm.types[t]!.extends;
    if (base && drawn(base)) out.push({ key: `<|${t}|${base}`, relation: null, from: t, to: base });
  }
  return out;
}
export const endName = (g: StudioGraph, end: string) => (end === '*' ? 'Anything' : end.startsWith('@') ? human(end.slice(1)) : g.label(end));
const nodeOf = (end: string) => (end.startsWith('@') ? groupNode(end.slice(1)) : typeNode(end));

/** What the arrangement comes from: as long as this is the same, so is it. */
export const shapeOf = (g: StudioGraph): string => [...g.types().map((t) => `${t}:${groupOf(g, t)}:${g.mm.types[t]!.fields.length}`), ...joinsOf(g).map((j) => j.key)].join();

/** Which groups are open, of those there are. */
export function openGroups(g: StudioGraph, group: string | null, put: Put): Set<string> {
  const names = g.groupNames();
  const built = g.layers().length > 1 ? g.layers().slice(0, -1).flat().flatMap((x) => x.types) : [];
  const few = g.types().length <= ALL_OPEN;
  // A type stands for its group only when nothing else of the group is elsewhere: a casino does not open all that is of a casino.
  const usual = (name: string) => (group ? name === group : few || built.filter((t) => groupOf(g, t) === name && !g.mm.types[t]!.extends).length > 0);
  return new Set(names.filter((n) => put.groups[n] ?? usual(n)));
}

// ---------- where things stand ----------

type Size = { w: number; h: number };

/** What leads to what, how much room what is written between them takes, and how much it says of their order: what is made of what says the most. */
type Tie = [from: string, to: string, name?: number, weight?: number];

/** Columns from left to right by what leads to what; a column too high goes on beside itself. What is tied to nothing comes last. */
export function columns(ids: string[], size: (id: string) => Size, ties: Tie[], aspect = 1.6, gap = APART): Map<string, Point> {
  const next = new Map<string, string[]>(ids.map((id) => [id, []]));
  const tied = new Set<string>();
  for (const [a, b] of ties) {
    if (a === b || !next.has(a) || !next.has(b)) continue;
    next.get(a)!.push(b);
    tied.add(a).add(b);
  }
  // The longest way to each; a way that comes back to where it began is not followed.
  const order: string[] = [];
  const state = new Map<string, 'open' | 'done'>();
  const back = new Set<string>();
  const walk = (id: string) => {
    state.set(id, 'open');
    for (const to of next.get(id)!) {
      if (state.get(to) === 'open') back.add(`${id}|${to}`);
      else if (!state.has(to)) walk(to);
    }
    state.set(id, 'done');
    order.unshift(id);
  };
  const led = new Set(ties.filter(([a, b]) => a !== b && next.has(a)).map(([, b]) => b));
  for (const id of [...ids].sort((a, b) => Number(led.has(a)) - Number(led.has(b))).reverse()) if (!state.has(id)) walk(id);
  const rank = new Map<string, number>(ids.map((id) => [id, 0]));
  for (const id of order) for (const to of next.get(id)!) if (!back.has(`${id}|${to}`)) rank.set(to, Math.max(rank.get(to)!, rank.get(id)! + 1));

  const layers: string[][] = [];
  for (const id of ids) if (tied.has(id)) (layers[rank.get(id)!] ??= []).push(id);
  const alone = ids.filter((id) => !tied.has(id));
  if (alone.length) layers.push(alone);

  const most = layers.reduce((n, l) => Math.max(n, l.length), 0);
  const room = ids.reduce((sum, id) => sum + (size(id).w + gap.x) * (size(id).h + gap.y), 0);
  const leads = (id: string) => ties.filter(([a, b]) => a === id && b !== id).length;
  /** With columns no higher than this, as far as a card allows. */
  const laid = (tall: number) => {
    const out = new Map<string, Point>();
    let x = 0;
    let before: string[] = [];
    for (const layer of layers) {
      if (!layer) continue;
      // The names between this column and the one before it have to fit there.
      const names = ties.filter(([a, b]) => (before.includes(a) && layer.includes(b)) || (before.includes(b) && layer.includes(a))).map(([, , w]) => w ?? 0);
      if (before.length) x += Math.max(gap.x, ...names.map((w) => w + 44));
      // Beside what leads to them, so that the lines cross less; what leads on stands nearer to where it leads.
      const pull = (id: string) => {
        const from = ties.filter(([a, b]) => b === id && out.has(a)).map(([a]) => out.get(a)!.y);
        return from.length ? from.reduce((s, y) => s + y, 0) / from.length : 0;
      };
      const pulls = new Map(layer.map((id) => [id, pull(id)]));
      const sorted = [...layer].sort((a, b) => pulls.get(a)! - pulls.get(b)! || (most > 4 ? leads(a) - leads(b) : 0));
      // As many columns as it takes, each about as high as the others.
      const long = (list: string[]) => list.reduce((s, id) => s + size(id).h + gap.y, -gap.y);
      const n = Math.max(1, Math.ceil(long(sorted) / (tall + gap.y)));
      const high = Math.max(long(sorted) / n, ...sorted.map((id) => size(id).h));
      let [y, wide, left] = [0, 0, n - 1];
      for (const id of sorted) {
        const s = size(id);
        if (y > 0 && left > 0 && y + s.h / 2 > high) {
          x += wide + gap.x;
          [y, wide, left] = [0, 0, left - 1];
        }
        out.set(id, { x, y });
        y += s.h + gap.y;
        wide = Math.max(wide, s.w);
      }
      x += wide;
      before = layer;
    }
    return out;
  };
  // As many columns as bring all of it nearest to the shape of the place it is seen in.
  const least = Math.max(Math.sqrt(room / aspect) / 2, ...ids.map((id) => size(id).h));
  const off = (at: Map<string, Point>) => {
    const r = around(ids.map((id) => ({ ...at.get(id)!, ...size(id) })), 0);
    return Math.abs(Math.log(r.w / r.h / aspect));
  };
  const ways = ids.length ? [1, 1.35, 1.8, 2.4, 3.2].map((n) => laid(least * n)) : [new Map<string, Point>()];
  return ways.reduce((best, way) => (off(way) < off(best) - 0.01 ? way : best));
}

/** What leads to others before what it leads to; where they lead to each other, the one that leads to more. */
function inOrder(ids: string[], ties: Tie[]): string[] {
  const left = [...ids];
  const out: string[] = [];
  while (left.length) {
    const lead = (id: string) => ties.reduce((n, [a, b, , w = 1]) => n + (a === b ? 0 : a === id && left.includes(b) ? w : b === id && left.includes(a) ? -w : 0), 0);
    const led = (id: string) => ties.some(([a, b]) => b === id && a !== id && left.includes(a));
    const leads = new Map(left.map((id) => [id, lead(id) + (led(id) ? 0 : 1000)]));
    const next = left.reduce((best, id) => (leads.get(id)! > leads.get(best)! ? id : best));
    out.push(next);
    left.splice(left.indexOf(next), 1);
  }
  return out;
}

/** Areas in rows, in the number of rows that brings all of it nearest to the shape of a window; a low one goes under the one before it while there is room. `more`: how much stands beside them. */
export function inRows(ids: string[], size: (id: string) => Size, more = 0, gap = BETWEEN): Map<string, Point> {
  const laid = (most: number) => {
    const out = new Map<string, Point>();
    let [top, high, x, y, wide] = [0, 0, 0, 0, 0];
    for (const id of ids) {
      const s = size(id);
      const under = y > top && y + s.h <= top + high && s.w <= Math.max(wide, CARD.width);
      if (!under && x + wide > 0) {
        x += wide + gap.x;
        [y, wide] = [top, 0];
        if (x + s.w > most) {
          top += high + gap.y;
          [x, y, high] = [0, top, 0];
        }
      }
      out.set(id, { x, y });
      y += s.h + Math.min(gap.y, 40);
      wide = Math.max(wide, s.w);
      high = Math.max(high, s.h);
    }
    return out;
  };
  const off = (at: Map<string, Point>) => {
    const r = around(ids.map((id) => ({ ...at.get(id)!, ...size(id) })), 0);
    return Math.abs(Math.log((r.w + more) / r.h / 1.6));
  };
  const least = Math.max(0, ...ids.map((id) => size(id).w));
  const ways = [1, 1.3, 1.7, 2.2, 2.8, 3.6, 5].map((n) => laid(least * n));
  return ids.length ? ways.reduce((best, way) => (off(way) < off(best) - 0.01 ? way : best)) : new Map();
}

const meet = (a: Rect, b: Rect, free: number) => a.x < b.x + b.w + free && b.x < a.x + a.w + free && a.y < b.y + b.h + free && b.y < a.y + a.h + free;

/** Each where it is asked to be, or as near to that as there is room; the first ones have it before the others. */
export function apart(rects: (Rect & { id: string })[], free = FREE): Map<string, Point> {
  const placed: Rect[] = [];
  const out = new Map<string, Point>();
  for (const r of rects) {
    const fits = (p: Point) => !placed.some((q) => meet({ ...r, ...p }, q, free - 0.5));
    let best: Point = { x: r.x, y: r.y };
    if (!fits(best)) {
      const xs = [r.x, ...placed.flatMap((q) => [q.x + q.w + free, q.x - r.w - free])];
      const ys = [r.y, ...placed.flatMap((q) => [q.y + q.h + free, q.y - r.h - free])];
      let far = Infinity;
      for (const x of xs) {
        for (const y of ys) {
          const d = Math.hypot(x - r.x, y - r.y);
          if (d < far && fits({ x, y })) [best, far] = [{ x, y }, d];
        }
      }
    }
    placed.push({ ...r, ...best });
    out.set(r.id, best);
  }
  return out;
}

const around = (rects: Rect[], side = EDGE.side, above = side === EDGE.side ? EDGE.top : side): Rect => {
  const [x, y] = [Math.min(...rects.map((r) => r.x)) - side, Math.min(...rects.map((r) => r.y)) - above];
  return { x, y, w: Math.max(...rects.map((r) => r.x + r.w)) + side - x, h: Math.max(...rects.map((r) => r.y + r.h)) + side - y };
};

/** The folded ones at the sides of the open ones: at the left what leads to them, at the right what they lead to, each as high as what it is tied to. `at`: how high an end stands; null: it is folded too. */
function beside(ids: string[], ties: Tie[], at: (end: string) => number | null, size: Size, middle: Rect): Map<string, Point> {
  const out = new Map<string, Point>();
  const high = new Map<string, number>();
  const right = new Set<string>();
  for (const id of ids) {
    const outs = ties.filter(([a]) => a === id).map(([, b]) => at(b)).filter((y) => y !== null);
    const ins = ties.filter(([, b]) => b === id).map(([a]) => at(a)).filter((y) => y !== null);
    const all = [...outs, ...ins];
    high.set(id, all.length ? all.reduce((s, y) => s + y, 0) / all.length : Infinity);
    if (ins.length >= outs.length) right.add(id);
  }
  const step = size.h + 44;
  for (const side of [1, -1]) {
    const mine = ids.filter((id) => right.has(id) === side > 0).sort((a, b) => high.get(a)! - high.get(b)!);
    const fit = Math.max(1, Math.floor((Math.max(middle.h, 3 * step) + 44) / step));
    const n = Math.ceil(mine.length / fit);
    for (let c = 0; c < n; c++) {
      // In more than one column, each takes every so many, so that both are as high as what they are tied to.
      const column = mine.filter((_, i) => i % n === c);
      const x = side > 0 ? middle.x + middle.w + SIDE + c * (size.w + SIDE) : middle.x - SIDE - size.w - c * (size.w + SIDE);
      const ys = column.map((id, i) => Math.min(high.get(id)!, middle.y + middle.h - (column.length - 1 - i) * step - size.h / 2) - size.h / 2);
      for (let i = 0; i < ys.length; i++) ys[i] = Math.max(ys[i]!, i ? ys[i - 1]! + step : middle.y);
      for (let i = ys.length - 2; i >= 0; i--) ys[i] = Math.min(ys[i]!, ys[i + 1]! - step);
      column.forEach((id, i) => out.set(id, { x, y: ys[i]! }));
    }
  }
  return out;
}

/** `group`: only this one, with what it is tied to folded around it; null: the whole model. `chosen`: a type whose attributes are listed in any case. */
export function chartOf(g: StudioGraph, group: string | null, put: Put, chosen: string | null = null): Chart {
  const all = g.types();
  const joins = joinsOf(g);
  const shown = openGroups(g, group, put);
  const grouped = (t: string) => groupOf(g, t);
  const own = (end: string) => (end.startsWith('@') ? end.slice(1) : grouped(end)) === group;
  const near = new Set<string>();
  if (group) {
    for (const j of joins) {
      if (own(j.from) || own(j.to)) for (const end of [j.from, j.to]) near.add(end.startsWith('@') ? groupNode(end.slice(1)) : grouped(end) ? groupNode(grouped(end)!) : typeNode(end));
    }
    near.add(groupNode(group));
  }
  const drawn = (id: string) => !group || near.has(id);
  const groups = g.groupNames().filter((n) => drawn(groupNode(n))).map((name) => ({ name, types: all.filter((t) => grouped(t) === name) })).filter((x) => x.types.length);
  const loose = all.filter((t) => !grouped(t) && drawn(typeNode(t)));
  const area = new Map(groups.map((x) => [x.name, x]));
  /** Where an end is drawn: at its card, its area, or the node it is folded into. */
  const seen = (end: string): string | null => {
    const name = end.startsWith('@') ? end.slice(1) : grouped(end);
    if (name) return !area.has(name) ? null : shown.has(name) && !end.startsWith('@') ? typeNode(end) : groupNode(name);
    return end !== '*' && loose.includes(end) ? typeNode(end) : null;
  };

  // ---------- cards ----------
  const many = groups.filter((x) => shown.has(x.name)).reduce((n, x) => n + x.types.length, loose.length);
  const listed = put.rows ?? (many || all.length) <= FEW_CARDS;
  const open = (t: string) => (put.shut[t] === undefined ? listed || t === chosen : !put.shut[t]);
  const rowsOf = (t: string): Row[] => {
    const own = g.mm.types[t]!.fields;
    const base = g.mm.types[t]!.extends;
    const taken = g.fields(t).filter((f) => !own.some((o) => o.name === f.name)).length;
    const links = joins.filter((j) => j.from === t && j.relation && (j.to === t || j.to === '*' || (j.to.startsWith('@') && j.to.slice(1) === grouped(t))));
    return [
      ...own.map((field): Row => ({ kind: 'field', field })),
      ...(base && taken ? [{ kind: 'base' as const, from: base, n: taken }] : []),
      ...links.map((j): Row => ({ kind: 'link', tie: j.key, text: `${g.relationLabel(g.mm.relations[j.relation!]!)} ${j.to === t ? lower(g.label(t)) : lower(endName(g, j.to))}` })),
    ];
  };
  const rows = new Map(all.map((t) => [t, rowsOf(t)]));
  const height = (t: string, is = open(t)) => (is ? CARD.head + CARD.pad + rows.get(t)!.length * CARD.row + CARD.foot : CARD.head);
  const sizeOf = (id: string): Size => ({ w: CARD.width, h: height(refName(id)) });
  /** As all cards are: one that is opened or shut by itself does not have the others arranged anew, they only make room. */
  const usual = (id: string): Size => ({ w: CARD.width, h: height(refName(id), listed) });

  // What leads to what: a base to its kinds, else as the relation says.
  const ways = joins.flatMap((j): Tie[] => {
    const [from, to] = j.relation ? [seen(j.from), seen(j.to)] : [seen(j.to), seen(j.from)];
    if (!from || !to) return [];
    const { text, how, kind } = saysOf(g, [j], { from: false, to: false });
    return [[from, to, text ? wideOf(text, how) : 0, kind === 'part' ? 4 : kind === 'link' ? 1 : 0.2]];
  });
  const last = new Map(Object.keys(put.at).map((id, i) => [id, i]));
  // The one that is worked on stays where it is while it grows; a new one does not push the others away.
  const first = (id: string) => (chosen && id === typeNode(chosen) && (put.at[id] || !last.size) ? Infinity : (last.get(id) ?? -1));
  const latest = (a: string, b: string) => (first(a) === first(b) ? 0 : first(b) - first(a));

  /** The cards of an open area, by the corner of the area. */
  const inside = new Map<string, (Rect & { id: string })[]>();
  /** The same before any of them was opened or shut by itself. */
  const before = new Map<string, Rect[]>();
  for (const x of groups) {
    if (!shown.has(x.name)) continue;
    const ids = x.types.map(typeNode);
    const auto = columns(ids, usual, ways, group ? 0.9 : 1.8);
    const stood = [...ids].sort((a, b) => auto.get(a)!.x - auto.get(b)!.x || auto.get(a)!.y - auto.get(b)!.y);
    const want = stood.sort(latest).map((id) => {
      const [px, py] = put.at[id] ?? [auto.get(id)!.x + EDGE.side, auto.get(id)!.y + EDGE.top];
      return { id, x: px, y: py, ...sizeOf(id) };
    });
    before.set(x.name, ids.map((id) => ({ ...auto.get(id)!, ...usual(id) })));
    const at = apart(want);
    inside.set(x.name, want.map((r) => ({ ...r, ...at.get(r.id)! })));
  }

  // ---------- areas, and what is in none ----------
  const blocks = [...groups.map((x) => groupNode(x.name)), ...loose.map(typeNode)];
  const block = (id: string, cards: Rect[] | undefined): Rect => (cards ? around(cards) : { x: 0, y: 0, ...(id.startsWith('group:') ? { w: CARD.width, h: CARD.head } : sizeOf(id)) });
  const rects = new Map(blocks.map((id) => [id, block(id, inside.get(id.slice(6)))]));
  const holder = (id: string) => (id.startsWith('type:') && grouped(id.slice(5)) ? groupNode(grouped(id.slice(5))!) : id);
  const between = ways.map(([a, b, ...more]): Tie => [holder(a), holder(b), ...more]);
  const was = (id: string) => block(id, before.get(id.slice(6)));
  const folded = (id: string) => id.startsWith('group:') && !shown.has(id.slice(6));
  const standing = blocks.filter((id) => !folded(id));
  // All folded, they are read like a page, what leads to others first; else the folded ones stand beside the open ones.
  const perRow = Math.ceil(Math.sqrt(blocks.length));
  const auto = standing.length ? inRows(inOrder(standing, between), was, blocks.some(folded) ? CARD.width + SIDE : 0) : new Map(inOrder(blocks, between).map((id, i) => [id, { x: (i % perRow) * (CARD.width + SIDE), y: Math.floor(i / perRow) * (CARD.head + 110) }]));
  if (standing.length) {
    const spot = (end: string): number | null => {
      const inIt = auto.get(holder(end));
      if (!inIt || folded(holder(end))) return null;
      const name = grouped(refName(end));
      const n = name && end.startsWith('type:') ? area.get(name)!.types.indexOf(end.slice(5)) : -1;
      const r = was(holder(end));
      return inIt.y + (n < 0 ? r.h / 2 : before.get(name!)![n]!.y - r.y + CARD.head / 2);
    };
    beside(blocks.filter(folded), ways, spot, { w: CARD.width, h: CARD.head }, around(standing.map((id) => ({ ...auto.get(id)!, w: was(id).w, h: was(id).h })), 0)).forEach((p, id) => auto.set(id, p));
  }
  /** A card that was moved stands in an area that comes as early. */
  const lastIn = (id: string) => Math.max(last.get(id) ?? -1, ...(id.startsWith('group:') ? area.get(id.slice(6))!.types.map((t) => last.get(typeNode(t)) ?? -1) : []));
  const want = [...auto.keys()].sort((a, b) => lastIn(b) - lastIn(a)).map((id) => {
    const r = rects.get(id)!;
    const [px, py] = put.at[id] ?? [auto.get(id)!.x - r.x, auto.get(id)!.y - r.y];
    return { id, x: px + r.x, y: py + r.y, w: r.w, h: r.h };
  });
  const stands = apart(want, 30);

  const cards: Card[] = [];
  const areas: Area[] = [];
  const card = (t: string, p: Point): Card => ({ id: typeNode(t), type: t, group: grouped(t), open: open(t), rows: rows.get(t)!, ...p, ...sizeOf(typeNode(t)) });
  for (const x of groups) {
    const id = groupNode(x.name);
    const r = rects.get(id)!;
    const p = stands.get(id)!;
    const [dx, dy] = [p.x - r.x, p.y - r.y];
    const any = joins.filter((j) => j.from === `@${x.name}` && j.relation && (j.to === '*' || (j.to.startsWith('@') ? j.to.slice(1) : grouped(j.to)) === x.name));
    const links = any.map((j) => ({ tie: j.key, text: `${g.relationLabel(g.mm.relations[j.relation!]!)} ${lower(endName(g, j.to))}` }));
    areas.push({ id, name: human(x.name), types: x.types, open: shown.has(x.name), links, ...p, w: r.w, h: r.h });
    for (const c of inside.get(x.name) ?? []) cards.push(card(c.id.slice(5), { x: c.x + dx, y: c.y + dy }));
  }
  for (const t of loose) cards.push(card(t, stands.get(typeNode(t))!));
  const { wires, spans } = wiresOf(g, group ? joins.filter((j) => own(j.from) || own(j.to)) : joins, cards, areas, seen);
  const everything = [...cards, ...areas, ...spans];
  return { rows: listed, cards, areas, wires, room: everything.length ? around(everything, 8) : { x: 0, y: 0, w: 0, h: 0 } };
}
const refName = (id: string) => (refOf(id) as { name: string }).name;

/** All of it kept where it is now, so that what is new finds a place among it. */
export function keepAll(chart: Chart, put: Put): Put {
  const corner = new Map(chart.areas.map((a) => [a.id, a]));
  const now: Put['at'] = {};
  for (const r of [...chart.areas, ...chart.cards]) {
    const by = ('type' in r && r.group && corner.get(groupNode(r.group))) || { x: 0, y: 0 };
    now[r.id] = [Math.round(r.x - by.x), Math.round(r.y - by.y)];
  }
  // Those of folded groups keep their places, and those moved before are still the last ones.
  const had = Object.keys(put.at);
  return { ...put, at: Object.fromEntries([...Object.keys(now).filter((id) => !put.at[id]), ...had].map((id) => [id, now[id] ?? put.at[id]!])) };
}

/** The same with `moved` put elsewhere: it stays there, and others make room. */
export function keep(chart: Chart, put: Put, moved: string, to: Point): Put {
  const all = keepAll(chart, put);
  const card = chart.cards.find((c) => c.id === moved);
  const by = (card?.group && chart.areas.find((a) => a.id === groupNode(card.group!))) || { x: 0, y: 0 };
  const { [moved]: _was, ...rest } = all.at;
  return { ...all, at: { ...rest, [moved]: [Math.round(to.x - by.x), Math.round(to.y - by.y)] } };
}

// ---------- lines ----------

/** About how wide a name is on its line. */
const wideOf = (text: string, how: string) => Math.ceil(text.length * 6.9 + (how ? how.length * 6 + 4 : 0) + 22);

/** What is said of some joins drawn as one line; `hidden`: which of its ends is folded away, and so is named on it. */
function saysOf(g: StudioGraph, joins: Join[], hidden: { from: boolean; to: boolean }): Pick<Wire, 'text' | 'how' | 'kind'> {
  const rs = uniq(joins.map((j) => j.relation));
  const r = rs.length === 1 && rs[0] ? g.mm.relations[rs[0]]! : null;
  const kind: Wire['kind'] = joins.every((j) => !j.relation) ? 'kind' : joins.some((j) => ['composition', 'containment'].includes(g.mm.relations[j.relation ?? '']?.kind ?? '')) ? 'part' : 'link';
  const name = r ? g.relationLabel(r) : '';
  const froms = uniq(joins.map((j) => j.from));
  const tos = uniq(joins.map((j) => j.to));
  const to = lower(endName(g, tos[0]!));
  // What is folded away is named on the line, as long as it is one and the name of the relation does not say it.
  const text =
    kind === 'kind' ? '' : r && froms.length === 1 && hidden.from ? `${endName(g, froms[0]!)} ${lower(name)}` : r && tos.length === 1 && hidden.to && !name.toLowerCase().includes(to) ? `${name} ${to}` : r ? name : `${joins.length} relations`;
  return { text, how: r && joins.length === 1 ? countSign(countOf(g.mm, r.name, joins[0]!.from, joins[0]!.to)) : '', kind };
}

function wiresOf(g: StudioGraph, joins: Join[], cards: Card[], areas: Area[], seen: (end: string) => string | null): { wires: Wire[]; spans: Rect[] } {
  const folded = new Set(areas.filter((a) => !a.open).map((a) => a.id));
  const groupAt = new Map(cards.map((c) => [c.id, c.group ? groupNode(c.group) : null]));
  // Ends that are folded away share one line; between two cards each relation has its own.
  const lines = new Map<string, { from: string; to: string; joins: Join[] }>();
  for (const j of joins) {
    const [from, to] = [seen(j.from), seen(j.to)];
    if (!from || !to || from === to || groupAt.get(from) === to || groupAt.get(to) === from) continue;
    const key = folded.has(from) || folded.has(to) ? `${from}>${to}` : j.key;
    const had = lines.get(key);
    if (had) had.joins.push(j);
    else lines.set(key, { from, to, joins: [j] });
  }

  const pick = (r: Rect & { id: string }) => ({ id: r.id, x: r.x, y: r.y, w: r.w, h: r.h });
  const walls = [...cards, ...areas.filter((a) => !a.open)].map(pick);
  const names = areas.filter((a) => a.open).map((a) => ({ id: a.id, x: a.x + 8, y: a.y + 5, w: a.name.length * 7.5 + 28, h: 24 }));
  // An end that is a whole group stands at the name of its area.
  const ways = [...lines].map(([key, l]) => ({ key, from: l.from, to: l.to, trunk: l.joins.every((j) => !j.relation) ? `kinds of ${l.to}` : undefined }));
  const drawn = routes([...walls, ...names], ways);

  const wires = [...lines].map(([key, l]) => {
    const says = (j: Join) => (j.relation ? `${endName(g, j.from)} ${lower(g.relationLabel(g.mm.relations[j.relation]!))} ${lower(endName(g, j.to))}` : `${endName(g, j.from)} is a kind of ${lower(endName(g, j.to))}`);
    const said = saysOf(g, l.joins, { from: folded.has(l.from), to: folded.has(l.to) });
    const points = drawn.get(key)!;
    const [was, end] = [points[points.length - 2]!, points[points.length - 1]!];
    const far = Math.hypot(end.x - was.x, end.y - was.y) || 1;
    const [ux, uy] = [(end.x - was.x) / far, (end.y - was.y) / far];
    const [tip, half] = said.kind === 'kind' ? [12, 7] : [9, 5];
    const q = { x: end.x - ux * tip, y: end.y - uy * tip };
    const n = (x: number) => x.toFixed(1);
    return {
      ...said,
      key,
      joins: l.joins,
      from: l.from,
      to: l.to,
      title: l.joins.slice(0, 12).map(says).join('\n'),
      d: pathOf([...points.slice(0, -1), q]),
      tip: `M${n(end.x)} ${n(end.y)}L${n(q.x + uy * half)} ${n(q.y - ux * half)}L${n(q.x - uy * half)} ${n(q.y + ux * half)}Z`,
      at: q,
      quiet: !!said.text,
      points,
    };
  });

  // A name stands on its line where it covers nothing: no card, no other name, and no other line. Those between open types have the first choice.
  const taken: Rect[] = [...walls, ...names];
  const pieces = wires.flatMap((w) => w.points.slice(1).map((p, i) => ({ key: w.key, r: spanOf(w.points[i]!, p) })));
  const rank = (w: (typeof wires)[number]) => (w.kind === 'part' ? 0 : 1) + (folded.has(w.from) || folded.has(w.to) ? 2 : 0);
  for (const strict of [true, false]) {
    for (const w of [...wires].sort((a, b) => rank(a) - rank(b))) {
      if (!w.text || !w.quiet) continue;
      const wide = wideOf(w.text, w.how);
      const places = placesOn(w.points, wide);
      w.at = places[0]!;
      const at = places.find((p) => {
        const room = { x: p.x - wide / 2, y: p.y - 13, w: wide, h: 26 };
        return !taken.some((r) => overlap(room, r)) && !pieces.some((x) => (strict || !x.r.w) && x.key !== w.key && overlap(room, x.r));
      });
      if (!at) continue;
      w.at = at;
      w.quiet = false;
      taken.push({ x: at.x - wide / 2, y: at.y - 13, w: wide, h: 26 });
    }
  }
  return { wires: wires.map(({ points: _points, ...w }) => w), spans: [...taken, ...pieces.map((p) => p.r)] };
}
const spanOf = (p: Point, q: Point): Rect => ({ x: Math.min(p.x, q.x) - 1, y: Math.min(p.y, q.y) - 1, w: Math.abs(p.x - q.x) + 2, h: Math.abs(p.y - q.y) + 2 });

/** Where a name of this width may stand on a line: in the middle of the long level pieces first, then along the others. */
function placesOn(points: Point[], wide: number): Point[] {
  const out: { p: Point; cost: number }[] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [p, q] = [points[i]!, points[i + 1]!];
    const level = p.y === q.y;
    const long = Math.abs(q.x - p.x) + Math.abs(q.y - p.y);
    const spare = long - (level ? wide + 16 : 34);
    for (const t of spare > 0 ? [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9, 0, 1] : [0.5]) {
      // As far along as it may go without standing over an end of the piece.
      const u = spare > 0 ? (long / 2 + (t - 0.5) * spare) / long : 0.5;
      out.push({ p: { x: p.x + (q.x - p.x) * u, y: p.y + (q.y - p.y) * u }, cost: (spare > 0 ? 0 : 4) + (level ? 0 : 1) + Math.abs(t - 0.5) });
    }
  }
  return out.sort((a, b) => a.cost - b.cost).map((x) => x.p);
}
const overlap = (a: Rect, b: Rect) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));

/** The area a point is in, or the node of a folded group there. */
export const areaAt = (chart: Chart, p: Point): Area | null => chart.areas.find((a) => p.x > a.x && p.x < a.x + a.w && p.y > a.y && p.y < a.y + a.h) ?? null;
export const cardAt = (chart: Chart, p: Point): Card | null => chart.cards.find((c) => p.x > c.x - 6 && p.x < c.x + c.w + 6 && p.y > c.y - 6 && p.y < c.y + c.h + 6) ?? null;

/** What was kept in the browser, with anything that does not read as such left out. */
export function readPut(text: string | null): Put {
  try {
    const p = JSON.parse(text ?? '{}') as Partial<Put> | null;
    const flags = (x: unknown) => Object.fromEntries(Object.entries((x as object | undefined) ?? {}).filter((e): e is [string, boolean] => typeof e[1] === 'boolean'));
    const at = Object.fromEntries(Object.entries(p?.at ?? {}).filter(([, v]) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)));
    return { at, groups: flags(p?.groups), rows: typeof p?.rows === 'boolean' ? p.rows : null, shut: flags(p?.shut) };
  } catch {
    return NOTHING_PUT;
  }
}
