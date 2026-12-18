/**
 * The hierarchy as boxes in boxes. What is in what comes from the
 * metamodel's compositions and containment, or, in a view, from the steps of
 * the view; order is kept. Down to the pages it is a nested tree map. From a
 * page on its boxes stand as its parts do: the layout around the page's own
 * parts, at the place the metamodel marks for them ("slot"), side by side
 * where a type says so ("arrange"), else under each other. The types nest
 * likewise: what goes "into" the layout is in its place there. What a type
 * has as parts and what is a kind of it are kept apart. What is in nothing
 * stands in the group its type names. Pure.
 */
import { isSlot, typeGroups, type Links, type StepWalk, type ViewDefinition, type ViewWalk } from '@foligraph/core';
import { libraryNode, refOf, typeNode, type Level, type StudioGraph } from './graph';
import { composes, partsOf } from './parts';
import { partAt, stepWalk, type StepAt } from './views';

/** A place in the hierarchy: a node, and in a view the step it was reached by. One node may have many places. */
export interface Nook {
  id: string;
  step: StepAt;
  /** In a layout, around its slot: the page whose parts go there. */
  fill?: Nook;
  /** At a slot, a type that is around it too, as a section of the page in a section of its layout: named there, and not drawn a second time. */
  again?: boolean;
  /** A group around what is in nothing else: the types, or the shelves, that are left of it. */
  rest?: string[];
}
const keyOfNook = (n: Nook): string => `${n.step.join('.')}|${n.id}${n.again ? '+' : ''}${n.rest ? '#' : ''}${n.fill ? `<${keyOfNook(n.fill)}` : ''}`;

export interface NestOf {
  level: Level;
  /** Model: only the types of this group. */
  group?: string | null;
  /** Content: only these, each with what is in it. */
  ids?: string[] | null;
  /** Content: the view seen, with its steps. */
  view?: { view: ViewDefinition; walk: ViewWalk; links: Links } | null;
}

const uniq = <T>(list: T[]): T[] => [...new Set(list)];

export class Nesting {
  readonly tops: Nook[];
  private readonly held = new Map<string, Nook[]>();
  private readonly plain = new Map<string, Nook[]>();
  private readonly sizes = new Map<string, number>();
  /** The place each one was first found in, and where it is. */
  private readonly first = new Map<string, Nook>();
  private readonly over = new Map<string, Nook | null>();
  /** Entries that are in nothing, by type: kept on the shelf of their kind. */
  private readonly loose = new Map<string, string[]>();

  constructor(
    private readonly g: StudioGraph,
    private readonly of: NestOf,
  ) {
    const at = (id: string): Nook => ({ id, step: [] });
    const tops: Nook[] = [];
    const add = (n: Nook) => {
      if (this.first.has(n.id)) return;
      tops.push(n);
      this.flood(n);
    };
    if (of.ids) of.ids.map(at).forEach((n) => (tops.push(n), this.flood(n)));
    else if (of.view) of.view.walk.start.kept.map(at).forEach((n) => (tops.push(n), this.flood(n)));
    else if (of.level === 'model') {
      const { mm } = g;
      const all = g.types().filter((t) => !of.group || mm.types[t]!.group === of.group);
      const roots = all.filter((t) => !all.includes(mm.types[t]!.extends ?? ''));
      // What is built stands first, with all it is made of; where nothing is composed, each type is in its group.
      if (of.group || composes(mm)) for (const t of roots.filter((x) => g.tops.includes(x))) add(at(typeNode(t)));
      const loose: string[] = [];
      for (const id of [...this.outermost(roots.map(typeNode)), ...roots.map(typeNode)]) {
        if (this.first.has(id)) continue;
        loose.push(id);
        this.flood(at(id));
      }
      if (of.group) tops.push(...loose.map(at));
      else tops.push(...this.grouped(loose.map((id) => id.slice(5)), typeNode));
    } else {
      for (const s of g.starts()) for (const id of s.ids) if (refOf(id).kind === 'entry') add(at(id));
      // A prototype is in nothing, and on no shelf.
      for (const p of g.all()) if (g.prototype(p)) add(at(p));
      const rest = g.all().filter((p) => !this.first.has(p));
      // Where they hold each other in a circle, none is outermost: the first one found is.
      for (const p of [...this.outermost(rest), ...rest]) {
        if (this.first.has(p)) continue;
        const type = g.entry(p)!.type;
        this.loose.set(type, [...(this.loose.get(type) ?? []), p]);
        this.flood(at(p));
      }
      const kinds = new Set([...this.loose.keys()].map((t) => g.rootOf(t)));
      const shelves = g.types().filter((t) => kinds.has(t));
      for (const root of shelves) {
        const n = at(libraryNode(root));
        this.over.set(keyOfNook(n), null);
        this.first.set(n.id, n);
        this.shelve(n);
      }
      tops.push(...this.grouped(shelves, libraryNode));
    }
    this.tops = tops;
  }
  /** The nodes of these types in a box for each group; those in no group stand by themselves, after them. */
  private grouped(types: string[], node: (type: string) => string): Nook[] {
    return this.g.byGroup(types).flatMap((x): Nook[] => {
      const ids = x.types.map(node);
      if (x.label === null) return ids.map((id) => ({ id, step: [] }));
      const group: Nook = { id: x.key, step: [], rest: ids };
      this.over.set(keyOfNook(group), null);
      this.first.set(group.id, group);
      for (const n of this.inside(group)) this.over.set(keyOfNook(n), group);
      return [group];
    });
  }

  /** What is in none of the others. */
  private outermost(ids: string[]): string[] {
    const held = new Set(ids.flatMap((id) => this.inside({ id, step: [] }).map((n) => n.id).filter((x) => x !== id)));
    return ids.filter((id) => !held.has(id));
  }
  /** Notes where everything in a place is first met. */
  private flood(top: Nook) {
    const queue = [top];
    if (!this.over.has(keyOfNook(top))) this.over.set(keyOfNook(top), null);
    if (!this.first.has(top.id)) this.first.set(top.id, top);
    for (let i = 0; i < queue.length; i++) {
      for (const n of this.inside(queue[i]!)) {
        if (this.over.has(keyOfNook(n))) continue;
        this.over.set(keyOfNook(n), queue[i]!);
        if (!this.first.has(n.id)) this.first.set(n.id, n);
        queue.push(n);
      }
    }
  }
  /** The entries of a shelf are found on it, not at the top. */
  private shelve(shelf: Nook) {
    for (const n of this.inside(shelf)) {
      this.over.set(keyOfNook(n), shelf);
      if (refOf(n.id).kind !== 'library') continue;
      this.first.set(n.id, n);
      this.shelve(n);
    }
  }

  /** What is in a place, in order. */
  inside(n: Nook): Nook[] {
    const key = keyOfNook(n);
    let out = this.held.get(key);
    if (!out) this.held.set(key, (out = this.framed(n)));
    return out;
  }
  /** What a place holds by itself, its layout as one of its parts. */
  private own(n: Nook): Nook[] {
    const key = keyOfNook(n.rest ? n : { id: n.id, step: n.step });
    let out = this.plain.get(key);
    if (!out) this.plain.set(key, (out = this.read(n)));
    return out;
  }
  /** The same with a page inside its layout: its parts go where the layout has its slot. Its subpages stay beside. */
  private framed(n: Nook): Nook[] {
    const { g } = this;
    const own = this.own(n);
    if (refOf(n.id).kind === 'type') return this.framedType(n, own);
    if (refOf(n.id).kind !== 'entry') return own;
    if (n.fill) return g.slot(n.id) ? [...own, ...this.filling(n.fill)] : own.map((k) => (this.reachesSlot(k) ? { ...k, fill: n.fill! } : k));
    const frame = g.frameOf(n.id);
    const at = own.find((k) => k.id === frame) ?? (frame && !this.of.view ? { id: frame, step: [] } : null);
    if (!at || !this.reachesSlot(at)) return own;
    const inside = new Set(this.filling(n));
    return [{ ...at, fill: n }, ...own.filter((k) => k.id !== frame && !inside.has(k))];
  }
  /** The same for a type: what its parts go into ("into") holds them at its slot, and it has them nowhere else. */
  private framedType(n: Nook, own: Nook[]): Nook[] {
    const { g } = this;
    const ends = (type: string, relation: string) => new Set(g.groups(typeNode(type)).filter((x) => x.way === 'out' && x.relation === relation && x.own !== false).flatMap((x) => x.ids));
    const type = (id: string) => id.slice(5);
    if (n.fill) {
      if (!isSlot(g.mm, type(n.id))) return own.map((k) => (this.reachesSlotType(k.id) ? { ...k, fill: n.fill! } : k));
      const goes = g.intoOf(type(n.fill.id)).flatMap((r) => [...ends(type(n.fill!.id), r.name)]);
      return [...own, ...uniq(goes).map((id) => ({ id, step: [], again: true }))];
    }
    const said = g.intoOf(type(n.id)).filter((r) => [...ends(type(n.id), r.into!)].some((id) => this.reachesSlotType(id)));
    if (!said.length) return own;
    const frames = new Set(said.flatMap((r) => [...ends(type(n.id), r.into!)]));
    // By another relation it may be a part of the source itself.
    const elsewhere = new Set(g.groups(n.id).filter((x) => x.part && x.way !== 'in' && !said.some((r) => r.name === x.relation)).flatMap((x) => x.ids));
    const inside = new Set(said.flatMap((r) => [...ends(type(n.id), r.name)]).filter((id) => !elsewhere.has(id)));
    return own.filter((k) => !inside.has(k.id)).map((k) => (frames.has(k.id) && this.reachesSlotType(k.id) ? { ...k, fill: n } : k));
  }
  private reachesSlotType(id: string, seen = new Set<string>()): boolean {
    if (refOf(id).kind !== 'type' || seen.has(id)) return false;
    seen.add(id);
    return isSlot(this.g.mm, id.slice(5)) || this.own({ id, step: [] }).some((k) => this.reachesSlotType(k.id, seen));
  }
  private filling(page: Nook): Nook[] {
    const { g } = this;
    const frame = g.frameOf(page.id);
    const said = new Set(g.intoOf(g.entry(page.id)!.type).map((r) => r.name));
    const parts = new Set(partsOf(g.entries, g.mm, page.id).filter((p) => !said.size || said.has(p.relation ?? '')).map((p) => p.path));
    return this.own(page).filter((k) => k.id !== frame && parts.has(k.id) && !g.arranges(g.entry(k.id)!.type));
  }
  private reachesSlot(n: Nook, seen = new Set<string>()): boolean {
    if (seen.has(keyOfNook(n))) return false;
    seen.add(keyOfNook(n));
    return this.g.slot(n.id) || this.own(n).some((k) => this.reachesSlot(k, seen));
  }
  /** What something added in a place becomes a part of: at a slot, the page. */
  takes(n: Nook): string {
    return n.fill && this.g.slot(n.id) ? n.fill.id : n.id;
  }
  /** Whether the parts in a place stand as on a page: it is one, or is in one. */
  stands(way: Nook[]): boolean {
    return way.some((n) => refOf(n.id).kind === 'entry' && this.g.arranges(this.g.entry(n.id)!.type));
  }
  inRow(n: Nook): boolean {
    return refOf(n.id).kind === 'entry' && this.g.inRow(n.id);
  }
  private read(n: Nook): Nook[] {
    const { g, of } = this;
    const ref = refOf(n.id);
    if (ref.kind === 'entry') {
      if (of.view) return this.next(n.id, n.step, of.view);
      return uniq(g.groups(n.id).filter((x) => x.part && x.way !== 'in').flatMap((x) => x.ids)).map((id) => ({ id, step: [] }));
    }
    const at = (ids: string[]) => ids.map((id) => ({ id, step: [] }));
    if (n.rest) return at(n.rest);
    if (ref.kind === 'library') return at(this.shelf(ref.name));
    if (ref.kind === 'group') {
      const types = (typeGroups(g.mm).get(ref.name) ?? []).filter((t) => !g.files(t));
      return at(types.filter((t) => !types.includes(g.mm.types[t]!.extends ?? '')).map(typeNode));
    }
    // What a type takes over from its base is in its base's box.
    const base = g.mm.types[ref.name]?.extends;
    const taken = new Set(base ? g.groups(typeNode(base)).filter((x) => x.way === 'out').map((x) => x.key) : []);
    return at(uniq(g.groups(n.id).filter((x) => x.part && x.way !== 'in' && (x.own !== false || !taken.has(x.key))).flatMap((x) => x.ids)).filter((id) => refOf(id).kind === 'group' || !g.files(id.slice(5))));
  }
  /** The shelf of a type: those of its kinds, each on a shelf of its own, and its own entries. */
  private shelf(type: string): string[] {
    const { mm } = this.g;
    const any = (t: string): boolean => !!this.loose.get(t)?.length || Object.keys(mm.types).some((x) => mm.types[x]!.extends === t && any(x));
    const kinds = Object.keys(mm.types).filter((t) => mm.types[t]!.extends === type && any(t));
    const own = this.loose.get(type) ?? [];
    return !own.length && kinds.length === 1 ? this.shelf(kinds[0]!) : [...kinds.map(libraryNode), ...own];
  }
  /** Where the steps of a view lead from an entry. One that a deep step passes without keeping gives its place to what it leads to. */
  private next(path: string, step: StepAt, v: { view: ViewDefinition; walk: ViewWalk; links: Links }): Nook[] {
    const part = partAt(v.view, step);
    const out: Nook[] = [];
    for (const s of [...(part.deep && step.length ? [step] : []), ...(part.follow ?? []).map((_, i) => [...step, i])]) {
      const { relation, deep } = partAt(v.view, s);
      const kept = this.keptAt(v.walk, s);
      const seen = new Set([path]);
      const take = (from: string) => {
        for (const { to } of v.links.from(from, relation!)) {
          if (seen.has(to) || !this.g.entries.has(to)) continue;
          seen.add(to);
          if (kept.has(to)) out.push({ id: to, step: s });
          else if (deep) take(to);
        }
      };
      take(path);
    }
    return out;
  }
  private readonly keeps = new Map<StepWalk, Set<string>>();
  private keptAt(walk: ViewWalk, s: StepAt): Set<string> {
    const at = stepWalk(walk, s);
    let kept = this.keeps.get(at);
    if (!kept) this.keeps.set(at, (kept = new Set(at.kept)));
    return kept;
  }

  /** How much is in it: its innermost boxes when everything is drawn. What goes in circles is counted once. */
  size(n: Nook, way: Set<string> = new Set()): number {
    const key = keyOfNook(n);
    const known = this.sizes.get(key);
    if (known !== undefined) return known;
    way.add(n.id);
    const kids = this.inside(n).filter((k) => k.again || !way.has(k.id));
    const size = kids.reduce((sum, k) => sum + (way.has(k.id) ? 1 : this.size(k, way)), 0) || 1;
    way.delete(n.id);
    this.sizes.set(key, size);
    return size;
  }
  /** What is drawn in a place reached by a way: nothing is inside itself. */
  kids(way: Nook[]): Nook[] {
    const last = way.at(-1);
    if (!last) return this.tops;
    const on = new Set(way.map((n) => n.id));
    if (last.again && way.slice(0, -1).some((n) => n.id === last.id)) return [];
    return this.inside(last).filter((n) => n.again || !on.has(n.id));
  }

  /** The places an address names, one in the other; where it skips some, or names what is elsewhere, the first place its last node is in. */
  way(path: string[]): Nook[] {
    const walked: Nook[] = [];
    for (const id of path) {
      const next = this.kids(walked).find((n) => n.id === id);
      if (!next) break;
      walked.push(next);
    }
    if (walked.length === path.length) return walked;
    const last = [...path].reverse().find((id) => this.first.has(id));
    const out: Nook[] = [];
    for (let n: Nook | null | undefined = last ? this.first.get(last) : null; n && !out.includes(n); n = this.over.get(keyOfNook(n))) out.unshift(n);
    return out;
  }
  has(id: string): boolean {
    return this.first.has(id);
  }
  /** Whether what is in a type is a kind of it, not a part. */
  isKind(of: Nook | undefined, n: Nook): boolean {
    return !!of && !n.again && [of, n].every((x) => refOf(x.id).kind === 'type') && this.g.mm.types[n.id.slice(5)]?.extends === of.id.slice(5);
  }
  get ofTypes(): boolean {
    return this.of.level === 'model';
  }
}

// ---------- the drawing ----------

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Box extends Rect {
  /** The way to it, as one text: the same box wherever the drawing begins. */
  key: string;
  id: string;
  /** The ids from the top down to it. */
  path: string[];
  /** What something added in it becomes a part of. */
  takes: string;
  /** What has it there: the page, for what stands at its layout's slot; null: it is at the top. */
  holder: string | null;
  depth: number;
  /** "open": what is in it is drawn; "shut": there is no room for it. */
  state: 'leaf' | 'open' | 'shut';
  /** What is directly in it. */
  kids: Nook[];
  /** It marks a group, around what is in nothing else. */
  group?: boolean;
  /** Among the types: what it is a kind of, where it is drawn in that. */
  kindOf?: string;
  /** The key of the box it is drawn in; null: none. */
  parent: string | null;
  /** Its place among its neighbours, from 1, and how many they are. */
  nth: number;
  among: number;
}

/** The field in the box of a type in which its kinds are, apart from its parts. */
export interface Band extends Rect {
  id: string;
  /** The key of the box it is in; null: what is gone into. */
  parent: string | null;
}

export const MIN = { w: 84, h: 24 };
export const HEAD = 34;
const PAD = 8;
const GAP = 8;
/** Names are read along: a box is better wide than tall. */
const SHAPE = 2.1;

/** Areas put in rows that keep their order, as near to a good shape as they come; null when one of them would be too small to read. */
export function rows(weights: number[], to: Rect): Rect[] | null {
  const n = weights.length;
  if (!n || to.w < MIN.w || to.h < MIN.h) return null;
  const scale = (to.w * to.h) / weights.reduce((a, b) => a + b, 0);
  const area = weights.map((w) => w * scale);
  const logs = area.map(Math.log);
  // The best way to break what comes before each box into rows.
  const best: { cost: number; from: number }[] = [{ cost: 0, from: 0 }];
  for (let end = 1; end <= n; end++) {
    let [sum, l, l2, min] = [0, 0, 0, Infinity];
    let found = { cost: Infinity, from: end - 1 };
    for (let from = end - 1; from >= 0; from--) {
      sum += area[from]!;
      l += logs[from]!;
      l2 += logs[from]! ** 2;
      min = Math.min(min, area[from]!);
      const h = sum / to.w;
      if (min / h < MIN.w + GAP - 0.01) {
        if (end - from > 1) break;
        continue;
      }
      if (h < MIN.h + GAP - 0.01) continue;
      const good = Math.log(h * h * SHAPE);
      const cost = best[from]!.cost + l2 - 2 * good * l + (end - from) * good * good;
      if (cost < found.cost) found = { cost, from };
    }
    best.push(found);
  }
  if (best[n]!.cost === Infinity) return null;
  const breaks: [number, number][] = [];
  for (let end = n; end > 0; end = best[end]!.from) breaks.unshift([best[end]!.from, end]);
  const out: Rect[] = [];
  let y = to.y;
  for (const [from, end] of breaks) {
    const h = area.slice(from, end).reduce((a, b) => a + b, 0) / to.w;
    let x = to.x;
    for (let i = from; i < end; i++) {
      const w = area[i]! / h;
      out.push({ x: x + GAP / 2, y: y + GAP / 2, w: w - GAP, h: h - GAP });
      x += w;
    }
    y += h;
  }
  return out;
}

/** From "as much room as it holds" to "the same for each". */
const FAIR = [0.8, 0.62, 0.45, 0.25, 0];
const bodyOf = (r: Rect): Rect => ({ x: r.x + PAD - GAP / 2, y: r.y + HEAD, w: r.w - 2 * PAD + GAP, h: r.h - HEAD - PAD + GAP / 2 });

/** The name of a field of kinds, and the room around them. */
const CAP = 27;
const EDGE = 7;
const bandOf = (r: Rect): Rect => ({ x: r.x + EDGE - GAP / 2, y: r.y + CAP - GAP / 2, w: r.w - 2 * EDGE + GAP, h: r.h - CAP - EDGE + GAP });

/** How parts are arranged: how high one with nothing in it is, and one that is shut, how narrow one may get beside others. */
interface Hand {
  leaf: (id: string, w: number) => number;
  shut: number;
  min: number;
}
/** In a tree map a page is small: its boxes are no higher than their names. */
const SMALL: Hand = { leaf: () => MIN.h, shut: MIN.h, min: MIN.w };
const DEEPEST = 12;

/**
 * The boxes of what is in a place, for a sheet this wide and at least this
 * high. Above the pages they share the sheet, which grows when what is
 * directly in the place needs more room; what is deeper is drawn as far as
 * there is room for it. A page and what is in it is as high as it comes to,
 * with all that is in it; `leaf` says how high a box with nothing in it is.
 */
export function boxes(nesting: Nesting, way: Nook[], width: number, height: number, leaf: (id: string, w: number) => number = () => 48): { boxes: Box[]; bands: Band[]; height: number } {
  let out: Box[] = [];
  let bands: Band[] = [];
  const full: Hand = { leaf, shut: 58, min: 132 };

  // ---------- arranged, as on a page ----------
  /** How many stand beside each other: all, or as many as there is room for, the same in each line. */
  const across = (n: number, w: number, row: boolean, hand: Hand) => (row ? Math.ceil(n / Math.ceil(n / Math.max(1, Math.min(n, Math.floor(w / (hand.min + GAP)))))) : 1);
  const lines = (over: Nook[], kids: Nook[], w: number, hand: Hand, deep: number): { high: number; kids: Nook[] }[] => {
    const per = across(kids.length, w, over.length > 0 && nesting.inRow(over.at(-1)!), hand);
    return Array.from({ length: Math.ceil(kids.length / per) }, (_, i) => {
      const line = kids.slice(i * per, (i + 1) * per);
      return { kids: line, high: GAP + Math.max(...line.map((k) => high([...over, k], w / line.length - GAP, hand, deep))) };
    });
  };
  /** The layout around a page is drawn down to the page's own parts, or not at all: it takes none of the depth. */
  const opened = (n: Nook, deep: number) => deep > 0 || !!n.fill;
  const under = (n: Nook, deep: number) => (n.fill ? deep : deep - 1);
  const total = (l: { high: number }[]) => l.reduce((sum, x) => sum + x.high, 0);
  const high = (here: Nook[], w: number, hand: Hand, deep: number): number => {
    const kids = nesting.kids(here);
    if (!kids.length) return hand.leaf(here.at(-1)!.id, w);
    const body = bodyOf({ x: 0, y: 0, w, h: 0 });
    return !opened(here.at(-1)!, deep) || body.w < MIN.w + GAP ? hand.shut : total(lines(here, kids, body.w, hand, under(here.at(-1)!, deep))) - body.h;
  };
  /** Room to spare goes to every line alike. */
  const stand = (kids: Nook[], to: Rect, over: Nook[], parent: string | null, hand: Hand, deep: number) => {
    const all = lines(over, kids, to.w, hand, deep);
    const more = Math.max(1, to.h / total(all));
    let y = to.y;
    let nth = 0;
    for (const line of all) {
      const w = to.w / line.kids.length;
      line.kids.forEach((n, i) => {
        const here = [...over, n];
        const r = { x: to.x + i * w + GAP / 2, y: y + GAP / 2, w: w - GAP, h: line.high * more - GAP };
        const inner = nesting.kids(here);
        const body = bodyOf(r);
        const opens = inner.length > 0 && opened(n, deep) && body.w >= MIN.w + GAP;
        const key = add(r, here, inner, opens, parent, ++nth, kids.length);
        if (opens) stand(inner, body, here, key, hand, under(n, deep));
      });
      y += line.high * more;
    }
  };
  /** How deep a page can be drawn in a box of the tree map; 0: not at all. */
  const depthIn = (here: Nook[], r: Rect): number => {
    for (let deep = 1; deep <= DEEPEST; deep++) if (high(here, r.w, SMALL, deep) > r.h || bodyOf(r).w < MIN.w + GAP) return deep - 1;
    return DEEPEST;
  };

  // ---------- sharing the sheet ----------
  /** What is in a place as ways to it. A page with no room for its arrangement shows its parts and those of its layout as one. */
  const loose = (here: Nook[]): Nook[][] => nesting.kids(here).flatMap((k) => (k.fill && refOf(k.id).kind === 'entry' && nesting.kids([...here, k]).length ? loose([...here, k]) : [[...here, k]]));
  /** The same as it shares the room: each part by itself, and the kinds together in one field. */
  const cellsOf = (over: Nook[], ways: Nook[][]): { ways: Nook[][]; kinds: boolean }[] => {
    const kind = (w: Nook[]) => nesting.isKind(over.at(-1), w.at(-1)!);
    const kinds = ways.filter(kind);
    return [...ways.filter((w) => !kind(w)).map((w) => ({ ways: [w], kinds: false })), ...(kinds.length ? [{ ways: kinds, kinds: true }] : [])];
  };
  const weigh = (ways: Nook[][], p: number) => ways.reduce((sum, k) => sum + nesting.size(k.at(-1)!) ** p, 0);
  const fits = (here: Nook[], r: Rect): boolean => {
    if (nesting.stands(here) && depthIn(here, r)) return true;
    const cells = cellsOf(here, loose(here));
    return FAIR.some((p) => {
      const at = rows(cells.map((c) => weigh(c.ways, p)), bodyOf(r));
      return !!at && cells.every((c, i) => !c.kinds || FAIR.some((q) => rows(c.ways.map((k) => weigh([k], q)), bandOf(at[i]!))));
    });
  };
  interface Shared {
    at: { here: Nook[]; r: Rect }[];
    band: Rect | null;
    seen: number;
  }
  /** Of the ways to share the room, all with readable names, the one in which the most can be seen inside. */
  const share = (over: Nook[], ways: Nook[][], to: Rect, cells = cellsOf(over, ways)): Shared | null => {
    let best: Shared | null = null;
    for (const p of FAIR) {
      const rects = rows(cells.map((c) => weigh(c.ways, p)), to);
      if (!rects) continue;
      const now: Shared = { at: [], band: null, seen: 0 };
      const whole = cells.every((c, i) => {
        const r = rects[i]!;
        if (!c.kinds) {
          const [here] = c.ways as [Nook[]];
          const inner = loose(here).length;
          now.at.push({ here, r });
          now.seen += inner && fits(here, r) ? inner : 0;
          return true;
        }
        const kinds = share(over, c.ways, bandOf(r), c.ways.map((w) => ({ ways: [w], kinds: false })));
        if (!kinds) return false;
        now.at.push(...kinds.at);
        now.seen += kinds.seen;
        now.band = r;
        return true;
      });
      if (whole && (!best || now.seen > best.seen)) best = now;
    }
    return best;
  };
  const add = (r: Rect, here: Nook[], kids: Nook[], open: boolean, parent: string | null, nth: number, among: number): string => {
    const n = here.at(-1)!;
    const key = here.map(keyOfNook).join('>');
    out.push({ ...r, key, id: n.id, path: here.map((x) => x.id), takes: nesting.takes(n), holder: here.length > 1 ? nesting.takes(here.at(-2)!) : null, depth: here.length - way.length, state: !kids.length ? 'leaf' : open ? 'open' : 'shut', kids, parent, nth, among, ...(n.rest && { group: true }), ...(nesting.isKind(here.at(-2), n) && { kindOf: here.at(-2)!.id }) });
    return key;
  };
  const put = ({ at, band }: Shared, over: Nook[], parent: string | null) => {
    if (band) bands.push({ ...band, id: over.at(-1)!.id, parent });
    at.forEach(({ here, r }, i) => {
      const inner = nesting.kids(here);
      const deep = inner.length && nesting.stands(here) ? depthIn(here, r) : 0;
      const parts = inner.length && !deep ? loose(here) : [];
      const shared = parts.length ? share(here, parts, bodyOf(r)) : null;
      const key = add(r, here, parts.length ? parts.map((x) => x.at(-1)!) : inner, deep > 0 || !!shared, parent, i + 1, at.length);
      if (deep) stand(inner, bodyOf(r), here, key, SMALL, under(here.at(-1)!, deep));
      if (shared) put(shared, here, key);
    });
  };

  const kids = nesting.kids(way);
  if (!kids.length || width < MIN.w + GAP) return { boxes: out, bands, height };
  // One page alone has the sheet to itself.
  if (nesting.stands(way) || (kids.length === 1 && nesting.stands(kids))) {
    const tall = total(lines(way, kids, width, full, DEEPEST));
    stand(kids, { x: 0, y: 0, w: width, h: tall }, way, null, full, DEEPEST);
    return { boxes: out, bands, height: Math.max(height, Math.ceil(tall)) };
  }
  const ways = kids.map((k) => [...way, k]);
  let tall = Math.max(height, MIN.h + GAP);
  const shareAt = (h: number) => share(way, ways, { x: 0, y: 0, w: width, h });
  const grown = () => shareAt((tall = Math.ceil(tall * 1.12)));
  let at = shareAt(tall);
  while (!at) at = grown();
  // The types are few: the sheet grows, within reason, where so much more of them can be seen that it is worth the way down.
  if (nesting.ofTypes) {
    const first = tall;
    let best: { out: Box[]; bands: Band[]; tall: number; worth: number } | null = null;
    for (; at && tall <= first * 2; at = grown()) {
      [out, bands] = [[], []];
      put(at, way, null);
      const worth = out.length / (tall / first) ** 0.6;
      if (!best || worth > best.worth) best = { out, bands, tall, worth };
    }
    return { boxes: best!.out, bands: best!.bands, height: best!.tall };
  }
  // Pages side by side (those of a site) get the room to be recognised, within reason.
  if (way.length) {
    const pages = ways.filter((k) => nesting.stands(k) && nesting.kids(k).length);
    const cramped = (to: Shared) => to.at.some(({ here, r }) => pages.includes(here) && !depthIn(here, r));
    const [was, first] = [tall, at];
    while (cramped(at) && tall < was * 2.5) at = grown() ?? at;
    if (cramped(at)) [tall, at] = [was, first];
  }
  put(at, way, null);
  return { boxes: out, bands, height: tall };
}
