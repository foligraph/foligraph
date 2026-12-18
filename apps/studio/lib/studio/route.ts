/**
 * Lines between boxes, drawn the way a plan of streets is: along straight
 * ways that keep clear of every box, with few turns, side by side where they
 * share a way. Those of one trunk run as one until they part. Pure.
 */
import type { Point, Rect } from './chart';

export interface Box extends Rect {
  id: string;
}
export interface Way {
  key: string;
  from: string;
  to: string;
  /** Lines with the same one arrive as one. */
  trunk?: string;
}
type Side = 'l' | 'r' | 't' | 'b';

/** How far from a box the nearest way runs, and what is left free of it in any case. */
const CLEAR = 13;
const CLOSE = 6;
/** What a turn, and another line that is crossed, cost in length. */
const TURN = 50;
const CROSS = 36;
/** Lines side by side. */
const GAP = 10;
/** Where a line leaves the side of a box: at the height of its name. */
export const PORT = 23;

/** Directions: to the right, down, to the left, up. */
const DX = [1, 0, -1, 0];
const DY = [0, 1, 0, -1];
const SIDES: { side: Side; dir: number }[] = [{ side: 'r', dir: 0 }, { side: 'b', dir: 1 }, { side: 'l', dir: 2 }, { side: 't', dir: 3 }];

interface Found {
  way: Way;
  a: Box;
  b: Box;
  /** The sides it leaves and arrives by. */
  sides: [Side, Side];
  /** Level and upright in turn: the y of a level piece, the x of an upright one. */
  at: number[];
}
const level = (side: Side) => side === 'l' || side === 'r';
const isLevel = (f: Found, i: number) => level(f.sides[0]) === (i % 2 === 0);

const sorted = (list: number[]) => [...new Set(list.map(Math.round))].sort((a, b) => a - b);
const indexIn = (list: number[]) => new Map(list.map((v, i) => [v, i]));

/** The first one out is the one that costs least. */
class Heap {
  private readonly keys: number[] = [];
  private readonly vals: number[] = [];
  get size() {
    return this.keys.length;
  }
  push(key: number, val: number) {
    const { keys, vals } = this;
    let i = keys.length;
    keys.push(key);
    vals.push(val);
    while (i > 0) {
      const up = (i - 1) >> 1;
      if (keys[up]! <= key) break;
      keys[i] = keys[up]!;
      vals[i] = vals[up]!;
      i = up;
    }
    keys[i] = key;
    vals[i] = val;
  }
  pop(): number {
    const { keys, vals } = this;
    const out = vals[0]!;
    const key = keys.pop()!;
    const val = vals.pop()!;
    const n = keys.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1]! < keys[c]!) c++;
        if (keys[c]! >= key) break;
        keys[i] = keys[c]!;
        vals[i] = vals[c]!;
        i = c;
      }
      keys[i] = key;
      vals[i] = val;
    }
    return out;
  }
}

/** The points of each line, from the edge of one box to the edge of the other. */
export function routes(boxes: Box[], ways: Way[]): Map<string, Point[]> {
  const box = new Map(boxes.map((b) => [b.id, b]));
  const portY = (b: Box) => Math.round(b.y + Math.min(PORT, b.h / 2));
  const portX = (b: Box) => Math.round(b.x + b.w / 2);
  const xs = sorted(boxes.flatMap((b) => [b.x - CLEAR, portX(b), b.x + b.w + CLEAR]));
  const ys = sorted(boxes.flatMap((b) => [b.y - CLEAR, portY(b), b.y + b.h + CLEAR]));
  const [nx, ny] = [xs.length, ys.length];
  const [ix, iy] = [indexIn(xs), indexIn(ys)];
  const shut = new Uint8Array(nx * ny);
  /** To the right of a crossing, and below it. */
  const wall = [new Uint8Array(nx * ny), new Uint8Array(nx * ny)];
  for (const b of boxes) {
    const [x1, x2, y1, y2] = [b.x - CLOSE, b.x + b.w + CLOSE, b.y - CLOSE, b.y + b.h + CLOSE];
    for (let i = 0; i < nx; i++) {
      if (xs[i]! >= x2 || (i + 1 < nx ? xs[i + 1]! : xs[i]!) <= x1) continue;
      for (let j = 0; j < ny; j++) {
        if (ys[j]! >= y2 || (j + 1 < ny ? ys[j + 1]! : ys[j]!) <= y1) continue;
        const [inX, inY] = [xs[i]! > x1, ys[j]! > y1];
        if (inX && inY) shut[i * ny + j] = 1;
        if (inY) wall[0]![i * ny + j] = 1;
        if (inX) wall[1]![i * ny + j] = 1;
      }
    }
  }

  // ---------- one after the other, the short ones first ----------
  /** Which lines run along each piece: 0 none, -1 several, else the number of its trunk. */
  const used = [new Int32Array(nx * ny), new Int32Array(nx * ny)];
  const trunks = new Map<string, number>();
  const cost = new Float64Array(nx * ny * 4);
  const came = new Int32Array(nx * ny * 4);
  const far = (w: Way) => {
    const [a, b] = [box.get(w.from)!, box.get(w.to)!];
    return Math.abs(a.x + a.w / 2 - b.x - b.w / 2) + Math.abs(a.y + a.h / 2 - b.y - b.h / 2);
  };
  const gate = (b: Box, side: Side): number => {
    const x = side === 'l' ? b.x - CLEAR : side === 'r' ? b.x + b.w + CLEAR : portX(b);
    const y = side === 't' ? b.y - CLEAR : side === 'b' ? b.y + b.h + CLEAR : portY(b);
    const node = ix.get(Math.round(x))! * ny + iy.get(Math.round(y))!;
    return shut[node] ? -1 : node;
  };
  const found: Found[] = [];
  for (const way of [...ways].sort((p, q) => far(p) - far(q))) {
    const [a, b] = [box.get(way.from)!, box.get(way.to)!];
    const name = way.trunk ?? way.key;
    const me = trunks.get(name) ?? trunks.set(name, trunks.size + 1).get(name)!;
    const heap = new Heap();
    cost.fill(Infinity);
    for (const { side, dir } of SIDES) {
      const node = gate(a, side);
      if (node < 0) continue;
      const s = node * 4 + dir;
      cost[s] = side === 'r' ? 0 : 14;
      came[s] = -1;
      heap.push(cost[s]!, s);
    }
    // It arrives against the side it arrives at.
    const ends = new Map<number, Side>();
    for (const { side, dir } of SIDES) {
      const node = gate(b, side);
      if (node >= 0) ends.set(node * 4 + ((dir + 2) % 4), side);
    }
    const done = new Uint8Array(nx * ny * 4);
    let end = -1;
    while (heap.size) {
      const s = heap.pop();
      if (done[s]) continue;
      done[s] = 1;
      if (ends.has(s)) {
        end = s;
        break;
      }
      const [node, dir] = [s >> 2, s & 3];
      const [i, j] = [Math.floor(node / ny), node % ny];
      // A turn where it stands.
      for (const d of [(dir + 1) % 4, (dir + 3) % 4]) {
        const t = node * 4 + d;
        if (cost[s]! + TURN < cost[t]!) {
          cost[t] = cost[s]! + TURN;
          came[t] = s;
          heap.push(cost[t]!, t);
        }
      }
      const [i2, j2] = [i + DX[dir]!, j + DY[dir]!];
      if (i2 < 0 || j2 < 0 || i2 >= nx || j2 >= ny) continue;
      const to = i2 * ny + j2;
      const lane = dir % 2;
      const piece = dir < 2 ? node : to;
      if (wall[lane]![piece] || shut[to]) continue;
      const by = used[lane]![piece]!;
      const along = Math.abs(xs[i2]! - xs[i]!) + Math.abs(ys[j2]! - ys[j]!);
      const across = used[1 - lane]!;
      const before = 1 - lane ? to - 1 : to - ny;
      const other = across[to] || (before >= 0 && (lane ? i2 > 0 : j2 > 0) ? across[before]! : 0);
      const next = cost[s]! + along * (by === me ? 0.1 : by ? 1.25 : 1) + (other && other !== me ? CROSS : 0);
      const t = to * 4 + dir;
      if (next < cost[t]!) {
        cost[t] = next;
        came[t] = s;
        heap.push(next, t);
      }
    }
    if (end < 0) {
      // Shut in: straight at it, whatever is between.
      found.push({ way, a, b, sides: ['r', 'l'], at: [portY(a), Math.round((a.x + a.w + b.x) / 2), portY(b)] });
      continue;
    }
    const steps = [end];
    while (came[steps[0]!]! >= 0) steps.unshift(came[steps[0]!]!);
    const at: number[] = [];
    let dir = -1;
    for (let n = 0; n < steps.length; n++) {
      const [node, d] = [steps[n]! >> 2, steps[n]! & 3];
      if (d !== dir) at.push(d % 2 ? xs[Math.floor(node / ny)]! : ys[node % ny]!);
      dir = d;
      const was = n ? steps[n - 1]! >> 2 : node;
      if (was !== node) {
        const piece = Math.min(was, node);
        const lane = used[d % 2]!;
        lane[piece] = lane[piece] && lane[piece] !== me ? -1 : me;
      }
    }
    const first = SIDES.find((x) => x.dir === (steps[0]! & 3))!.side;
    found.push({ way, a, b, sides: [first, ends.get(end)!], at });
  }
  sideBySide(found, boxes);
  return new Map(found.map((f) => [f.way.key, pointsOf(f)]));
}

const edge = (b: Box, side: Side) => (side === 'l' ? b.x : side === 'r' ? b.x + b.w : side === 't' ? b.y : b.y + b.h);

function pointsOf(f: Found): Point[] {
  const { at } = f;
  const n = at.length;
  const point = (v: number, u: number, i: number): Point => (isLevel(f, i) ? { x: u, y: v } : { x: v, y: u });
  const out = [point(at[0]!, edge(f.a, f.sides[0]), 0)];
  for (let i = 0; i + 1 < n; i++) out.push(point(at[i]!, at[i + 1]!, i));
  out.push(point(at[n - 1]!, edge(f.b, f.sides[1]), n - 1));
  return out;
}

/** From where to where a piece runs. */
function reach(f: Found, i: number): [number, number] {
  const u = i ? f.at[i - 1]! : edge(f.a, f.sides[0]);
  const v = i + 1 < f.at.length ? f.at[i + 1]! : edge(f.b, f.sides[1]);
  return u < v ? [u, v] : [v, u];
}

/** Pieces that run together, as one: of one line, or of all of a trunk. */
interface Lane {
  level: boolean;
  at: number;
  parts: { f: Found; i: number }[];
  from: number;
  to: number;
  /** How far it may be moved. */
  low: number;
  high: number;
  /** It ends at a box: it stays near the height of its name. */
  port: boolean;
  /** Where it comes from and goes to, across. */
  pull: number;
}

/** Lines on the same way are put beside each other, in the middle of the way, in the order in which they part. */
function sideBySide(found: Found[], boxes: Box[]) {
  for (const flat of [false, true]) {
    const lanes: Lane[] = [];
    for (const f of found) {
      f.at.forEach((at, i) => {
        if (isLevel(f, i) !== flat) return;
        const [from, to] = reach(f, i);
        const had = f.way.trunk ? lanes.find((l) => l.at === at && l.parts[0]!.f.way.trunk === f.way.trunk && l.from <= to && from <= l.to) : undefined;
        if (had) {
          had.parts.push({ f, i });
          [had.from, had.to] = [Math.min(had.from, from), Math.max(had.to, to)];
        } else lanes.push({ level: flat, at, parts: [{ f, i }], from, to, low: -Infinity, high: Infinity, port: false, pull: at });
      });
    }
    for (const l of lanes) {
      for (const b of boxes) {
        const [u1, u2, v1, v2] = flat ? [b.x, b.x + b.w, b.y, b.y + b.h] : [b.y, b.y + b.h, b.x, b.x + b.w];
        if (u2 <= l.from || u1 >= l.to) continue;
        if (v2 <= l.at) l.low = Math.max(l.low, v2 + CLOSE);
        if (v1 >= l.at) l.high = Math.min(l.high, v1 - CLOSE);
      }
      const pulls: number[] = [];
      for (const { f, i } of l.parts) {
        for (const [on, b] of [[i === 0, f.a], [i === f.at.length - 1, f.b]] as const) {
          if (!on) continue;
          l.port = true;
          const [v, s] = flat ? [b.y, b.h] : [b.x, b.w];
          [l.low, l.high] = [Math.max(l.low, v + 9), Math.min(l.high, v + s - 9)];
        }
        for (const v of [f.at[i - 2], f.at[i + 2]]) if (v !== undefined) pulls.push(v);
      }
      if (pulls.length) l.pull = pulls.reduce((s, v) => s + v, 0) / pulls.length;
      // In the middle of a way that has two sides; a wide place is no way.
      if (!l.port && l.high - l.low < 260) l.at = (l.low + l.high) / 2;
    }
    const left = new Set(lanes);
    for (const l of lanes) {
      if (!left.delete(l)) continue;
      const band = [l];
      for (let n = 0; n < band.length; n++) {
        const p = band[n]!;
        for (const q of left) {
          if (Math.abs(p.at - q.at) < GAP && p.from < q.to + GAP && q.from < p.to + GAP) {
            left.delete(q);
            band.push(q);
          }
        }
      }
      band.sort((p, q) => p.pull - q.pull || p.at - q.at);
      const low = Math.max(...band.map((p) => p.low));
      const high = Math.min(...band.map((p) => p.high));
      const gap = band.length > 1 ? Math.min(GAP, Math.max(0, high - low) / (band.length - 1)) : 0;
      const wide = gap * (band.length - 1);
      const ported = band.filter((p) => p.port);
      const about = (ported.length ? ported : band).reduce((s, p) => s + p.at, 0) / (ported.length || band.length);
      const start = high >= low ? Math.max(low, Math.min(high - wide, about - wide / 2)) : about;
      band.forEach((p, n) => {
        const at = Math.max(p.low, Math.min(p.high, start + n * gap));
        for (const { f, i } of p.parts) f.at[i] = at;
      });
    }
  }
}

/** A line through the points, with its corners rounded. */
export function pathOf(points: Point[], round = 9): string {
  const n = (v: number) => Number(v.toFixed(1));
  let out = `M${n(points[0]!.x)} ${n(points[0]!.y)}`;
  for (let i = 1; i < points.length; i++) {
    const [p, q, r] = [points[i - 1]!, points[i]!, points[i + 1]];
    const before = Math.hypot(q.x - p.x, q.y - p.y);
    const after = r ? Math.hypot(r.x - q.x, r.y - q.y) : 0;
    const by = Math.min(round, before / 2, after / 2);
    if (!r || by < 0.5) {
      out += `L${n(q.x)} ${n(q.y)}`;
      continue;
    }
    const [u, v] = [by / before, by / after];
    out += `L${n(q.x - (q.x - p.x) * u)} ${n(q.y - (q.y - p.y) * u)}Q${n(q.x)} ${n(q.y)} ${n(q.x + (r.x - q.x) * v)} ${n(q.y + (r.y - q.y) * v)}`;
  }
  return out;
}
