/**
 * Where the nodes of a graph stand. An open entry is a box: its name is the
 * head of it, and what is in it alone stands in rows inside, in its order. WebCola (its layout
 * class alone, without its D3 adaptors) then brings tied areas and nodes
 * near, keeps any two from covering each other with the room their names
 * take, and packs separate pieces side by side. The one file that knows the
 * library.
 */
import { Layout, type InputNode } from 'webcola/dist/src/layout';
import type { Net } from './net';

export interface Spot {
  id: string;
  /** The middle of the room it takes: its disc, and its name below. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Of the disc. */
  r: number;
  /** It is the head of its box: a small disc with the name beside it, across the box. */
  head?: true;
}
/** How much a name takes below its disc. */
export const NAME_H = 18;
/** What is left free around each. */
const GAP = 8;
const WIDEST = 140;
/** The head of a box: how high it is, the radius of its disc, and how wide its name, with what ties it beside it, may make it. */
const HEAD = { height: 26, r: 9, widest: 250 };
/** Between an area and what is in it. */
export const EDGE = 12;
/** It comes to rest within this many milliseconds, also where the last of it would still shift a little. */
const LONGEST = 4000;

/** The more is tied to it, the larger. */
export const radius = (ties: number) => Math.round(Math.min(34, 13 + 3.2 * Math.sqrt(ties)));
export const middle = (s: Spot) => (s.head ? s.y : s.y - NAME_H / 2);
/** The middle of its disc from left to right: that of a head is at its left end. */
export const across = (s: Spot) => (s.head ? s.x - s.width / 2 + s.r + 4 : s.x);

/** The room an open one takes with all that it holds. */
export interface Area {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What the library moves: a node, or an area with all that is in it. */
type Unit = InputNode & { id: string; x: number; y: number; width: number; height: number; fixed: number; px?: number; py?: number };
/** A node or an area laid out by itself, all of it measured from its upper left corner. */
interface Part {
  w: number;
  h: number;
  spots: Spot[];
  areas: ({ id: string } & Area)[];
}

class Runner extends Layout {
  onTick: () => void = () => undefined;
  onEnd: () => void = () => undefined;
  private frame = 0;
  /** In the frames of the browser, so that what moves is seen moving; over when nothing is seen to move any more. */
  protected override kick(): void {
    cancelAnimationFrame(this.frame);
    const until = performance.now() + LONGEST;
    let calm = 0;
    let was = this.nodes().map((n) => [n.x, n.y] as const);
    const step = () => {
      const t = performance.now();
      // Two steps a frame where there is time for them: it comes to rest sooner.
      const done = this.tick() || (performance.now() - t < 7 && this.tick());
      const now = this.nodes().map((n) => [n.x, n.y] as const);
      calm = now.every(([x, y], i) => Math.hypot(x - was[i]![0], y - was[i]![1]) < 0.3) ? calm + 1 : 0;
      was = now;
      this.onTick();
      if (done || calm > 5 || performance.now() > until) {
        this.halt();
        this.onEnd();
      } else this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
  /** At rest, and ready to be moved again: the library goes on only from a layout that has ended. */
  halt() {
    cancelAnimationFrame(this.frame);
    this.alpha(0);
    this.tick();
  }
}

/** Where they stood before: a graph seen again, or after an edit, is found as it was. */
export interface Kept {
  at: Map<string, { x: number; y: number }>;
  /** Put there by hand. */
  pinned: Set<string>;
}

export class Arrangement {
  readonly spots = new Map<string, Spot>();
  private readonly units: Unit[] = [];
  private readonly parts = new Map<string, Part>();
  /** The one that each is moved with. */
  private readonly unitOf = new Map<string, Unit>();
  private readonly run = new Runner();

  constructor(net: Net, nameOf: (id: string) => string, size: { width: number; height: number }, kept?: Kept) {
    const topOf = (id: string): string => {
      const h = net.holder.get(id);
      return h && net.areas.has(h) ? topOf(h) : id;
    };
    const tops = new Map(net.ids.map((id) => [id, topOf(id)]));
    const near = new Map<string, Set<string>>();
    for (const l of net.lines) {
      const [a, b] = [tops.get(l.from)!, tops.get(l.to)!];
      if (a === b) continue;
      for (const [x, y] of [[a, b], [b, a]] as const) (near.get(x) ?? near.set(x, new Set()).get(x)!).add(y);
    }
    const was = (id: string) => kept?.at.get(id);
    /** Near what it is tied to or was in, and no two at the same place. */
    const beside = (id: string, i: number) => {
      const p = was(net.holder.get(id) ?? '') ?? [...(near.get(id) ?? [])].map(was).find((x) => x);
      return p && { x: p.x + 70 * Math.cos(i * 2.4), y: p.y + 60 * Math.sin(i * 2.4) };
    };
    for (const id of new Set(tops.values())) {
      const part = partOf(net, nameOf, id);
      const p = was(id) ?? (kept ? beside(id, this.units.length) : undefined);
      const unit = { id, width: part.w, height: part.h, fixed: kept?.pinned.has(id) && was(id) ? 1 : 0, ...(p ?? {}) } as Unit;
      this.units.push(unit);
      this.parts.set(id, part);
      for (const s of part.spots) {
        this.spots.set(s.id, { ...s });
        this.unitOf.set(s.id, unit);
      }
    }
    const index = new Map(this.units.map((u, i) => [u.id, i]));
    const links = [...near].flatMap(([a, all]) => [...all].filter((b) => a < b).map((b) => ({ source: index.get(a)!, target: index.get(b)! })));
    // One with many ties gets longer lines, so that what hangs off it has room around it; so does one that is large.
    // And the more there are, the longer all of them, or the many are pressed into a strip.
    const long = 26 + this.units.length / 12;
    const large = (u: Unit) => Math.max(0, Math.hypot(u.width, u.height) / 2 - 50);
    const apart = (l: { source: unknown; target: unknown }) => {
      const [a, b] = [l.source, l.target].map((x) => (typeof x === 'number' ? this.units[x]! : (x as Unit))) as [Unit, Unit];
      const [m, n] = [near.get(a.id)!, near.get(b.id)!];
      const both = [...m].filter((x) => n.has(x)).length;
      return long * (1 + 0.7 * Math.sqrt(m.size + n.size - 2 * both)) + large(a) + large(b);
    };
    this.run
      .size([size.width, size.height])
      .nodes(this.units)
      .links(links)
      .avoidOverlaps(true)
      .handleDisconnected(!kept)
      .linkDistance(apart)
      .convergenceThreshold(0.01);
    if (this.units.length) this.run.start(kept ? 0 : 30, 0, kept ? 10 : 40, 0, false);
    if (!kept && this.units.length) {
      // What is tied to nothing is put in rows below the rest; then any two that are still over each other make room.
      const loose = this.units.filter((u) => !near.has(u.id));
      inRows(loose, this.units.filter((u) => near.has(u.id)));
      this.run.handleDisconnected(false).start(0, 0, 15, 0, false);
    }
    this.place();
  }

  /** All that is in an area goes where the area is. */
  private place() {
    for (const u of this.units) {
      for (const s of this.parts.get(u.id)!.spots) {
        const spot = this.spots.get(s.id)!;
        [spot.x, spot.y] = [u.x - u.width / 2 + s.x, u.y - u.height / 2 + s.y];
      }
    }
  }

  /** Goes on until it comes to rest. */
  settle(onTick: () => void, onEnd: () => void) {
    this.run.onTick = () => (this.place(), onTick());
    this.run.onEnd = () => (this.place(), onEnd());
    if (this.units.length) this.run.resume();
  }
  stop() {
    this.run.halt();
    this.place();
  }

  /** Where the areas are now, the outer ones first. */
  areas(): Map<string, Area> {
    return new Map(this.units.flatMap((u) => this.parts.get(u.id)!.areas.map(({ id, ...r }) => [id, { ...r, x: u.x - u.width / 2 + r.x, y: u.y - u.height / 2 + r.y }] as const)));
  }

  /** Takes a node along, with the area it is in; the rest makes room. */
  drag(id: string, x: number, y: number) {
    const u = this.unitOf.get(id)!;
    const s = this.parts.get(u.id)!.spots.find((p) => p.id === id)!;
    u.fixed = 1;
    u.px = x - s.x + u.width / 2;
    u.py = y - s.y + u.height / 2;
    this.run.resume();
  }
  get kept(): Kept {
    return { at: new Map(this.units.map((u) => [u.id, { x: u.x, y: u.y }])), pinned: new Set(this.units.filter((u) => u.fixed).map((u) => u.id)) };
  }
}

function inRows(loose: Unit[], rest: Unit[]) {
  if (!loose.length) return;
  const room = loose.reduce((sum, u) => sum + (u.width + GAP) * (u.height + GAP), 0);
  const [left, right, low] = rest.length
    ? [Math.min(...rest.map((u) => u.x - u.width / 2)), Math.max(...rest.map((u) => u.x + u.width / 2)), Math.max(...rest.map((u) => u.y + u.height / 2)) + 40]
    : [0, Math.sqrt(room * 1.6), 0];
  let [x, y, high] = [left, low, 0];
  for (const u of loose) {
    if (x > left && x + u.width > right) [x, y, high] = [left, y + high + GAP, 0];
    [u.x, u.y] = [x + u.width / 2, y + u.height / 2];
    x += u.width + GAP;
    high = Math.max(high, u.height);
  }
}

/** A node by itself; an open one is a box, with its name as the head and what it holds in rows inside, in their order. */
function partOf(net: Net, nameOf: (id: string) => string, id: string): Part {
  const r = radius(net.ties.get(id) ?? 0);
  const [w, h] = [Math.max(2 * r, Math.min(WIDEST, nameOf(id).length * 6.4 + 20)) + GAP, 2 * r + NAME_H + GAP];
  const held = net.areas.get(id);
  if (!held) return { w, h, spots: [{ id, r, x: w / 2, y: h / 2, width: w, height: h }], areas: [] };
  const least = Math.min(HEAD.widest, nameOf(id).length * 6.8 + 2 * HEAD.r + 76);
  const parts = held.map((k) => partOf(net, nameOf, k));
  // About half as wide again as it is high.
  const room = parts.reduce((sum, p) => sum + (p.w + GAP) * (p.h + GAP), 0);
  const most = Math.max(Math.sqrt(room * 1.6), least, ...parts.map((p) => p.w));
  const rows: Part[][] = [[]];
  let long = 0;
  for (const p of parts) {
    if (long && long + GAP + p.w > most) {
      rows.push([]);
      long = 0;
    }
    rows.at(-1)!.push(p);
    long += (long ? GAP : 0) + p.w;
  }
  const wide = (row: Part[]) => row.reduce((sum, p) => sum + p.w + GAP, -GAP);
  const inner = Math.max(least, ...rows.map(wide));
  const out: Part = { w: inner + 2 * EDGE, h: 0, spots: [{ id, r: HEAD.r, x: EDGE + inner / 2, y: EDGE + HEAD.height / 2 - 2, width: inner, height: HEAD.height, head: true }], areas: [] };
  let y = EDGE + HEAD.height + GAP / 2;
  for (const row of rows) {
    let x = EDGE + (inner - wide(row)) / 2;
    const high = Math.max(...row.map((p) => p.h));
    for (const p of row) {
      out.spots.push(...p.spots.map((s) => ({ ...s, x: s.x + x, y: s.y + y })));
      out.areas.push(...p.areas.map((a) => ({ ...a, x: a.x + x, y: a.y + y })));
      x += p.w + GAP;
    }
    y += high + GAP;
  }
  out.h = y - GAP + EDGE;
  out.areas.unshift({ id, x: 4, y: 4, w: out.w - 8, h: out.h - 8 });
  return out;
}
