/**
 * The graph the Studio draws: entries and content types as nodes of one
 * shape, each with its neighbours in named groups. Every lens (path, nested,
 * map, gallery, table, data) and every "+" reads from here, so content and
 * its model look and work the same. Nothing in it knows a content type by
 * name: what a site is made of is read from the metamodel's relations. Pure.
 */
import {
  ancestorsOf,
  arrangeOf,
  baseOf,
  canContain,
  childTypesOf,
  deliveredGraph,
  edgesToTake,
  effectiveGraph,
  ownerOf,
  ownsType,
  expandEnd,
  fieldsOf,
  fieldWithRole,
  hasRoom,
  hasSlot,
  isA,
  isSlot,
  laidOut,
  relationsFrom,
  relationStartsAt,
  standsIn,
  subtypesOf,
  targetTypesOf,
  typeGroups,
  type ContentEntry,
  type ContentGraph,
  type Edge,
  type Field,
  type Metamodel,
  type RelationType,
} from '@foligraph/core';
import { pictureOf, shortDate } from './content';
import { partsOf, composes, hierarchyOf, isFiling, isWithin } from './parts';
import { human, lower, plural } from './words';

export type Level = 'content' | 'model';

/** A content type in the model, the shelf ("library") of a type's entries, a group of types: ids beside the entries' paths. */
export const typeNode = (name: string) => `type:${name}`;
export const libraryNode = (name: string) => `all:${name}`;
export const groupNode = (name: string) => `group:${name}`;

export type NodeRef = { kind: 'entry'; path: string } | { kind: 'type' | 'library' | 'group'; name: string };

export function refOf(id: string): NodeRef {
  const m = /^(type|all|group):(.*)$/.exec(id);
  if (!m) return { kind: 'entry', path: id };
  return { kind: m[1] === 'all' ? 'library' : (m[1] as 'type' | 'group'), name: m[2]! };
}

export type Glyph = 'site' | 'page' | 'frame' | 'folder' | 'rows';

/** What a node looks like in any lens. */
export interface NodeLook {
  id: string;
  name: string;
  /** A line under the name: what it is. */
  sub: string;
  hue: number;
  glyph: Glyph | null;
  /** Shown for what is made of nothing else: the place in the graph says no more of it. */
  letters: string;
  picture: string | null;
  /** A shelf's size. */
  count?: number;
}

/** "start": where a column begins; "kinds": types that extend it; "types": a shelf by type. */
export type GroupWay = 'out' | 'in' | 'kids' | 'kinds' | 'types' | 'start';

/** Neighbours of a node, under one name. */
export interface NodeGroup {
  key: string;
  way: GroupWay;
  /** The relation type, where one leads there. */
  relation: string | null;
  label: string;
  ids: string[];
  /** Made of them, not only linked to them. */
  part: boolean;
  many: boolean;
  required: boolean;
  /** The types a new or an added neighbour may have; empty: nothing is added here. The model is added to on its graph. */
  can: string[];
  note?: string;
  /** Model: said by the type itself, not by one it extends. */
  own?: boolean;
  /** The entry it is based on, or those based on it. No relation of the model leads there. */
  base?: true;
  /** Model: what each "used by" type uses it for. */
  subs?: Record<string, string>;
}

/** What is said on a link: a badge, a date. */
export const edgeText = (props: Record<string, unknown> | undefined): string =>
  Object.entries(props ?? {})
    .map(([k, v]) => (v === true ? human(k) : typeof v === 'string' && /^\d{4}-\d\d-\d\d/.test(v) ? `${human(k)} ${shortDate(v)}` : String(v)))
    .join(', ');

/** Who sees an entry, and when: one limit. */
export type Condition = { text: string } & ({ relation: string; to: string } | { field: string });

const uniq = <T>(list: T[]): T[] => [...new Set(list)];
const parentOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
const HUES = [214, 168, 32, 338, 262, 192, 12, 140, 296, 48, 230, 318, 100, 355];

export class StudioGraph {
  /** What points at each entry, by path. */
  private readonly incoming = new Map<string, { relation: string; from: string }[]>();
  private readonly hues = new Map<string, number>();
  private readonly byType = new Map<string, string[]>();
  /** Types nothing is made of: what is built (a site). */
  readonly tops: string[];
  /** Types made in one of another (a page in its layout), and those others. */
  readonly framed: Set<string>;
  readonly frames: Set<string>;

  /** Every entry with what comes from the one it is based on: what is drawn. */
  readonly entries: ContentGraph;

  /** The entries as their files say them, with those that an entry only holds because its base does ("echo"). */
  readonly laid: ContentGraph;

  constructor(
    /** The entries as their files say them: what is written begins here. */
    readonly own: ContentGraph,
    readonly mm: Metamodel,
    /** Graphs of the same things: the types have their colours from one, so that they stay the same, and count their entries in the other, of which this is a part. */
    private readonly like: { hues?: StudioGraph | undefined; counts?: StudioGraph | undefined } = {},
  ) {
    this.laid = laidOut(own, mm);
    const entries = (this.entries = effectiveGraph(this.laid, mm));
    for (const e of entries.values()) {
      const same = this.byType.get(e.type);
      if (same) same.push(e.path);
      else this.byType.set(e.type, [e.path]);
      for (const [relation, edges] of Object.entries(e.relations)) {
        for (const x of edges) {
          const list = this.incoming.get(x.to);
          if (list) list.push({ relation, from: e.path });
          else this.incoming.set(x.to, [{ relation, from: e.path }]);
        }
      }
    }
    const made = Object.values(mm.relations).filter((r) => r.kind === 'composition');
    const ends = (of: RelationType[], side: 'from' | 'to') => new Set(of.flatMap((r) => r.allow.flatMap((p) => expandEnd(mm, p[side]) ?? [])));
    const single = made.filter((r) => !r.many);
    this.framed = ends(single, 'from');
    this.frames = ends(single, 'to');
    if (made.length) {
      const [from, to] = [ends(made, 'from'), ends(made, 'to')];
      // What holds as its own something that is built is built too: a site of pages. A menu that holds its items is not.
      const kin = (a: string, b: string) => isA(mm, a, b) || isA(mm, b, a);
      const own = Object.keys(mm.types).flatMap((a) => Object.keys(mm.types).filter((b) => !kin(a, b) && ownsType(mm, a, b)).map((b) => [a, b] as const));
      for (const [, b] of own) to.add(b);
      for (let n = -1; n !== from.size; ) {
        n = from.size;
        for (const [a, b] of own) if (from.has(b)) from.add(a);
      }
      this.tops = [...from].filter((t) => !to.has(t));
    } else {
      this.tops = uniq([...entries.values()].filter((e) => !e.path.includes('/') && !isFiling(mm, e.type)).map((e) => e.type));
    }
    // A type keeps its colour when others are added: it is taken from its name.
    // Where two names come to the same, the one with more entries has it.
    const size = (t: string) => this.of(t).length;
    for (const [t, hue] of like.hues?.hues ?? []) if (mm.types[t] && this.rootOf(t) === t) this.hues.set(t, hue);
    for (const t of Object.keys(mm.types).filter((x) => this.rootOf(x) === x && !this.hues.has(x)).sort((a, b) => size(b) - size(a) || a.localeCompare(b))) {
      let h = 0;
      for (const c of t) h = (h * 31 + c.charCodeAt(0)) >>> 0;
      let at = h % HUES.length;
      for (let i = 0; i < HUES.length && [...this.hues.values()].includes(HUES[at]!) && this.hues.size < HUES.length; i++) at = (at + 1) % HUES.length;
      this.hues.set(t, HUES[at]!);
    }
  }

  // ---------- types ----------

  label(type: string): string {
    return this.mm.types[type]?.label || human(type);
  }
  /** The farthest type it extends, or itself. */
  rootOf(type: string): string {
    return ancestorsOf(this.mm, type).at(-1) ?? type;
  }
  hue(type: string): number {
    return this.hues.get(this.rootOf(type)) ?? 214;
  }
  fields(type: string): Field[] {
    return fieldsOf(this.mm, type);
  }
  fieldLabel(f: Field): string {
    return f.label || human(f.name);
  }
  /** The field that names an entry of the type, as the metamodel says ("role": "title"); null: its folder does. */
  titleField(type: string): string | null {
    return fieldWithRole(this.mm, type, 'title')?.name ?? null;
  }
  /** The type and those that extend it that entries can be of. */
  concrete(type: string): string[] {
    return [type, ...subtypesOf(this.mm, type)].filter((t) => this.mm.types[t] && !this.mm.types[t]!.abstract && !this.files(t));
  }
  /** Only files entries (a folder): never drawn. */
  files(type: string): boolean {
    return isFiling(this.mm, type);
  }
  /** Every type that is drawn, in the metamodel's order. */
  types(): string[] {
    return Object.keys(this.mm.types).filter((t) => !this.files(t));
  }
  /** Its place in the graph as a picture: what is built, what is framed, a frame, what holds parts. Null: none of these. */
  glyph(type: string): Glyph | null {
    if (this.files(type)) return 'folder';
    if (this.tops.includes(type) && composes(this.mm)) return 'site';
    if (this.framed.has(type)) return 'page';
    if (this.frames.has(type)) return 'frame';
    return this.nests(type) ? 'rows' : null;
  }
  /** Made of parts itself. */
  private nests(type: string): boolean {
    return relationsFrom(this.mm, type).some((r) => r.kind === 'composition');
  }
  private letters(label: string): string {
    const words = label.split(/\s+/).filter(Boolean);
    return ((words[0]?.[0] ?? '?') + (words[1]?.[0] ?? words[0]?.[1] ?? '')).toUpperCase();
  }

  // ---------- entries ----------

  entry(path: string): ContentEntry | undefined {
    return this.entries.get(path);
  }
  /** The entries of a type, with those of the types that extend it. */
  of(type: string, deep = true): string[] {
    if (!deep) return this.byType.get(type) ?? [];
    return [type, ...subtypesOf(this.mm, type)].flatMap((t) => this.byType.get(t) ?? []);
  }
  /** Every entry that is drawn. */
  all(): string[] {
    return [...this.entries.values()].filter((e) => !this.files(e.type)).map((e) => e.path);
  }
  name(path: string): string {
    const e = this.entries.get(path);
    const f = e && this.titleField(e.type);
    const v = f ? e!.fields[f] : undefined;
    return typeof v === 'string' && v.trim() ? v : human(path.slice(path.lastIndexOf('/') + 1));
  }
  /** Where a relation leads from an entry; what is missing is left out. */
  to(path: string, relation: string): string[] {
    return (this.entries.get(path)?.relations[relation] ?? []).map((e) => e.to).filter((p) => this.entries.has(p));
  }
  edge(path: string, relation: string, to: string): Edge | undefined {
    return this.entries.get(path)?.relations[relation]?.find((e) => e.to === to);
  }
  from(path: string, relation?: string): string[] {
    return uniq((this.incoming.get(path) ?? []).filter((x) => !relation || x.relation === relation).map((x) => x.from));
  }
  incomingOf(path: string): { relation: string; from: string }[] {
    return this.incoming.get(path) ?? [];
  }
  /** The entry it belongs to: the one whose folder it is in, unless that only files entries. */
  holder(path: string): string | null {
    const p = parentOf(path);
    const e = p ? this.entries.get(p) : undefined;
    return e && !this.files(e.type) ? p : null;
  }
  /** Everything an entry is a part of or linked from, without what its conditions say. */
  places(path: string): string[] {
    return uniq(this.incomingOf(path).filter((x) => !this.mm.relations[x.relation]?.condition).map((x) => x.from));
  }

  /** What it is a part of: where it is found in the hierarchy. */
  wholes(path: string): string[] {
    const holder = this.holder(path);
    return uniq([...this.incomingOf(path).filter((x) => this.mm.relations[x.relation]?.kind === 'composition').map((x) => x.from), ...(holder ? [holder] : [])]);
  }

  // ---------- an entry based on another ----------

  private sent: ContentGraph | null = null;
  /** What applications get: without those that are only a base. */
  get delivered(): ContentGraph {
    return (this.sent ??= deliveredGraph(this.entries, this.mm));
  }
  /** A pattern for others, which stands on its own. */
  prototype(path: string): boolean {
    return !!this.entries.get(path)?.abstract && ownerOf(this.entries, this.mm, path) === null;
  }
  /** The entry it is based on. */
  base(path: string): string | null {
    return baseOf(this.laid, this.mm, path);
  }
  /** The entries based on each entry, made once: in a working copy of 10,000 entries, asking each time would walk them all. */
  private bases?: Map<string, string[]>;
  /** The entries based on it; `deep`: also those based on them. As basedOnIt of core says, from an index. */
  basedOn(path: string, deep = false): string[] {
    if (!this.bases) {
      this.bases = new Map();
      for (const e of this.laid.values()) if (e.basedOn && e.basedOn !== e.path) this.bases.set(e.basedOn, [...(this.bases.get(e.basedOn) ?? []), e.path]);
    }
    const direct = (this.bases.get(path) ?? []).filter((p) => p !== path);
    if (!deep) return [...direct].sort();
    const out = new Set(direct);
    for (const p of out) for (const q of this.bases.get(p) ?? []) if (q !== path) out.add(q);
    return [...out].sort();
  }
  /** It has no file: its owner has it because the base of that holds what it is based on. */
  echo(path: string): boolean {
    return !!this.entries.get(path)?.echo;
  }
  /** The entry that holds this one in place of what its own base holds; null: it is no such entry. */
  standsIn(path: string): string | null {
    return standsIn(this.entries, this.mm, path);
  }
  /** What a relation, or the containment, gives an entry from its base, whether it has it or not. */
  given(path: string, relation: string): string[] {
    const base = this.base(path);
    const e = base ? this.entries.get(base) : undefined;
    if (!e) return [];
    if (relation !== this.holding()?.name) return edgesToTake(this.entries, this.mm, e, relation, path).map((x) => x.to).filter((p) => this.entries.has(p));
    return e.children.filter((c) => !this.entries.get(c)!.abstract);
  }
  /** The entry a link of this one, or what it holds (null), comes from, where it is not its own. */
  cameFrom(path: string, relation: string | null, to: string): string | null {
    const taken = this.entries.get(path)?.taken;
    return (relation ? taken?.relations[relation]?.[to] : taken?.children?.[to]) ?? null;
  }

  // ---------- where parts stand ----------

  /** Whether an entry marks where in a layout the parts of the page go. */
  slot(path: string): boolean {
    return isSlot(this.mm, this.entries.get(path)?.type ?? '');
  }
  /** Whether the parts of an entry stand side by side. */
  inRow(path: string): boolean {
    return arrangeOf(this.mm, this.entries.get(path)?.type ?? '') === 'row';
  }
  private readonly slotted = new Map<string, boolean>();
  private hasSlot(path: string): boolean {
    let has = this.slotted.get(path);
    if (has === undefined) this.slotted.set(path, (has = hasSlot(this.entries, this.mm, path)));
    return has;
  }
  /** The relations of a type whose targets go into what another of its relations names ("into"). */
  intoOf(type: string): RelationType[] {
    return relationsFrom(this.mm, type).filter((r) => r.into && this.mm.relations[r.into]);
  }
  /** What an entry stands in: what its parts go into, as the metamodel says ("into"); else the one entry it points at, by a composition where there are any, that has a slot and is not held by the entry itself. */
  frameOf(path: string): string | null {
    const e = this.entries.get(path);
    if (!e) return null;
    const said = this.intoOf(e.type);
    if (said.length) return said.map((r) => this.to(path, r.into!)[0]).find((to) => to && this.hasSlot(to)) ?? null;
    const made = composes(this.mm);
    for (const r of relationsFrom(this.mm, e.type)) {
      if (r.many || r.condition || r.kind === 'containment' || (made && r.kind !== 'composition')) continue;
      const to = this.to(path, r.name)[0];
      if (to && this.hasSlot(to) && !isWithin(this.entries, this.mm, path, to)) return to;
    }
    return null;
  }
  private arranged: Set<string> | null = null;
  /** Whether an entry of the type is a page or a layout: what stands in a frame, and the frames. Its parts are arranged, not packed. */
  arranges(type: string): boolean {
    if (!this.arranged) {
      this.arranged = new Set([...this.framed, ...this.frames]);
      for (const p of this.all()) {
        const frame = this.frameOf(p);
        if (frame) this.arranged.add(this.entries.get(p)!.type).add(this.entries.get(frame)!.type);
      }
    }
    return this.arranged.has(type);
  }

  // ---------- nodes ----------

  look(id: string): NodeLook {
    const ref = refOf(id);
    const blank = { id, hue: 214, glyph: null, picture: null };
    if (ref.kind === 'group') return { ...blank, name: human(ref.name), sub: 'Every type of the group', letters: this.letters(human(ref.name)), glyph: 'rows' };
    if (ref.kind !== 'entry') {
      const t = this.mm.types[ref.name];
      const label = this.label(ref.name);
      const n = ((ref.kind === 'type' && this.like.counts) || this).of(ref.name).length;
      const base = { id, hue: this.hue(ref.name), glyph: this.glyph(ref.name), letters: this.letters(label), picture: null };
      if (ref.kind === 'library') return { ...base, name: plural(label), sub: '', count: n };
      return { ...base, name: label, sub: t?.abstract ? 'A base for others' : n === 1 ? '1 entry' : `${n} entries` };
    }
    const e = this.entries.get(ref.path);
    if (!e) return { ...blank, name: human(ref.path.slice(ref.path.lastIndexOf('/') + 1)), sub: 'Missing', letters: '?' };
    const label = this.label(e.type);
    return { id, name: this.name(ref.path), sub: label, hue: this.hue(e.type), glyph: this.glyph(e.type), letters: this.letters(label), picture: pictureOf(this.mm, e) };
  }

  has(id: string): boolean {
    const ref = refOf(id);
    return ref.kind === 'entry' ? this.entries.has(ref.path) : ref.kind === 'group' ? typeGroups(this.mm).has(ref.name) : !!this.mm.types[ref.name];
  }

  /** The name of a relation read from its target. */
  backName(r: RelationType): string {
    if (r.inverseLabel) return r.inverseLabel;
    if (r.kind === 'containment') return 'Belongs to';
    if (r.kind === 'composition' && r.many) return 'Used in';
    return r.inverse ? human(r.inverse) : `${r.label || human(r.name)} of`;
  }
  relationLabel(r: RelationType): string {
    return r.label || human(r.name);
  }
  /** What a relation leads to, by its types: "layout", "section or widget". */
  farEnd(r: RelationType): string {
    const ends = uniq(r.allow.flatMap((p) => p.to));
    return ends.includes('*') ? 'anything' : ends.map((x) => lower(x.startsWith('@') ? human(x.slice(1)) : this.label(x))).join(' or ');
  }
  /** The folder tree, as a relation. */
  holding(): RelationType | undefined {
    return Object.values(this.mm.relations).find((r) => r.kind === 'containment');
  }
  /** The relation types an entry of a type may point by: its parts first, without those that say who sees it. */
  links(type: string): RelationType[] {
    const rank = (r: RelationType) => (r.kind === 'composition' ? (r.many ? 0 : 1) : 2);
    return relationsFrom(this.mm, type).filter((r) => !r.condition).sort((a, b) => rank(a) - rank(b));
  }
  /** The concrete types an entry of a type may point at by a relation. */
  targets(type: string, r: RelationType): string[] {
    return (targetTypesOf(this.mm, r, type) ?? Object.keys(this.mm.types)).filter((t) => this.mm.types[t] && !this.mm.types[t]!.abstract && !this.files(t));
  }
  /** The concrete types an entry of a type may hold as its own. None where the model has no relation for it; its old format says it in each type, or lets everything in. */
  holds(type: string): string[] {
    if (!this.holding() && Object.keys(this.mm.relations).length && !Object.values(this.mm.types).some((t) => t.children)) return [];
    return (childTypesOf(this.mm, type) ?? Object.keys(this.mm.types)).filter((t) => this.mm.types[t] && canContain(this.mm, type, t) && !this.files(t));
  }

  /** What hangs off a node, in groups. */
  groups(id: string): NodeGroup[] {
    const ref = refOf(id);
    if (ref.kind === 'entry') return this.entryGroups(ref.path);
    if (ref.kind === 'library') {
      const types = this.concrete(ref.name);
      return types
        .map((t) => ({ key: t, way: 'types' as const, relation: null, label: plural(this.label(t)), ids: this.of(t, false), part: true, many: true, required: false, can: [t] }))
        .filter((g) => g.ids.length || types.length === 1);
    }
    if (ref.kind === 'group') {
      return [{ key: 'group', way: 'types', relation: null, label: human(ref.name), ids: this.types().filter((t) => this.mm.types[t]!.group === ref.name).map(typeNode), part: true, many: true, required: false, can: [] }];
    }
    return this.mm.types[ref.name] ? this.typeGroups(ref.name) : [];
  }

  private entryGroups(path: string): NodeGroup[] {
    const e = this.entries.get(path);
    if (!e) return [];
    const links = this.links(e.type);
    // Two that read the same are told by what they lead to: "Contains layout".
    const alike = (r: RelationType) => links.some((x) => x !== r && this.relationLabel(x) === this.relationLabel(r));
    const out: NodeGroup[] = links.map((r) => ({
      key: r.name,
      way: 'out',
      relation: r.name,
      label: alike(r) ? `${this.relationLabel(r)} ${this.farEnd(r)}` : this.relationLabel(r),
      ids: uniq(this.to(path, r.name)),
      part: r.kind === 'composition',
      many: !!r.many,
      required: !!r.required,
      can: this.targets(e.type, r),
    }));
    const can = this.holds(e.type).filter((t) => hasRoom(this.entries, this.mm, path, t));
    if (can.length || e.children.length) {
      const held = uniq(e.children.map((c) => this.entries.get(c)!.type));
      const types = held.length ? held : can.slice(0, 2);
      out.push({ key: 'contains', way: 'kids', relation: null, label: types.length > 2 ? 'Its own' : types.map((t) => plural(this.label(t))).join(', '), ids: e.children, part: true, many: true, required: false, can });
    }
    const back = new Map<string, string[]>();
    for (const x of this.incomingOf(path)) back.set(x.relation, [...(back.get(x.relation) ?? []), x.from]);
    const names = [...back.keys()].filter((n) => this.mm.relations[n]);
    const condition = (n: string) => !!this.mm.relations[n]!.condition;
    const group = (n: string): NodeGroup => ({ key: `<${n}`, way: 'in', relation: n, label: this.backName(this.mm.relations[n]!), ids: uniq(back.get(n)!), part: false, many: true, required: false, can: [] });
    out.push(...names.filter((n) => !condition(n)).map(group));
    const holder = this.holder(path);
    if (holder) out.push({ key: '<contains', way: 'in', relation: null, label: this.holding() ? this.backName(this.holding()!) : 'Belongs to', ids: [holder], part: false, many: false, required: false, can: [] });
    out.push(...names.filter(condition).map(group));
    const based = (key: string, label: string, ids: string[]): NodeGroup => ({ key, way: 'in', relation: null, label, ids, part: false, many: true, required: false, can: [], base: true });
    const base = this.base(path);
    if (base) out.push(based('<base', 'Based on', [base]));
    const others = this.basedOn(path);
    if (others.length) out.push(based('<based', 'Based on it', others));
    return out;
  }

  private typeGroups(type: string): NodeGroup[] {
    const { mm } = this;
    const chain = [type, ...ancestorsOf(mm, type)];
    const node = (end: string) => (end.startsWith('@') ? groupNode(end.slice(1)) : typeNode(end));
    const out: NodeGroup[] = [];
    const all = [...this.links(type), ...Object.values(mm.relations).filter((r) => r.kind === 'containment' && relationStartsAt(mm, r, type)), ...relationsFrom(mm, type).filter((r) => r.condition)];
    for (const r of all) {
      const pairs = r.allow.filter((p) => p.from.some((f) => f === '*' || (f.startsWith('@') ? mm.types[type]?.group === f.slice(1) : chain.includes(f))));
      const ends = uniq(pairs.flatMap((p) => p.to));
      const from = chain.find((x) => r.allow.some((p) => p.from.includes(x)));
      out.push({
        key: r.name,
        way: 'out',
        relation: r.name,
        label: this.relationLabel(r),
        ids: ends.filter((x) => x !== '*' && (x.startsWith('@') || mm.types[x])).map(node),
        part: r.kind === 'composition' || r.kind === 'containment',
        many: !!r.many,
        required: !!r.required,
        can: [],
        own: from === type,
        note: ends.includes('*') ? 'anything' : r.kind === 'containment' ? 'as its own' : from !== type ? `from ${from ? lower(this.label(from)) : 'its group'}` : r.condition ? 'limits who sees it' : r.into && mm.relations[r.into] ? `in its ${this.farEnd(mm.relations[r.into]!)}` : r.many ? '' : 'one only',
      });
    }
    out.push({ key: 'kinds', way: 'kinds', relation: null, label: `Kinds of ${lower(this.label(type))}`, ids: Object.keys(mm.types).filter((t) => mm.types[t]!.extends === type).map(typeNode), part: true, many: true, required: false, can: [], own: true });
    const subs: Record<string, string> = {};
    for (const r of Object.values(mm.relations)) {
      for (const p of r.allow) {
        if (!p.to.some((x) => (x.startsWith('@') ? mm.types[type]?.group === x.slice(1) : chain.includes(x)))) continue;
        for (const f of p.from) {
          if (f === '*' || (mm.types[f] && this.files(f))) continue;
          const key = node(f);
          const label = this.relationLabel(r);
          subs[key] = subs[key] ? `${subs[key]}, ${lower(label)}` : label;
        }
      }
    }
    if (Object.keys(subs).length) out.push({ key: '<used', way: 'in', relation: null, label: 'Used by', ids: Object.keys(subs), part: false, many: true, required: false, can: [], subs });
    return out;
  }

  // ---------- where the content starts ----------

  /** The kinds of entries listed one by one at the start: what is built, and what is framed with its frames (pages, layouts). The rest has a shelf for each kind. */
  listed(): string[] {
    const roots = uniq([...this.tops, ...this.framed, ...this.frames].map((t) => this.rootOf(t)));
    const rank = (t: string) => (this.tops.includes(t) ? 0 : this.framed.has(t) ? 1 : 2);
    return roots.filter((t) => !this.files(t)).sort((a, b) => rank(a) - rank(b));
  }

  /** Where the content begins: what is built, one by one, and a shelf for each other kind. */
  starts(): NodeGroup[] {
    const start = (key: string, label: string, ids: string[], can: string[] = []): NodeGroup => ({ key, way: 'start', relation: null, label, ids, part: true, many: true, required: false, can });
    const listed = this.listed();
    // What is built of most comes first: a casino before its help centre.
    const size = (p: string) => partsOf(this.entries, this.mm, p).length;
    const ids = (t: string) => (this.tops.some((x) => this.rootOf(x) === t) ? [...this.of(t)].sort((a, b) => size(b) - size(a)) : this.of(t));
    const rest = uniq(this.types().map((t) => this.rootOf(t))).filter((t) => !listed.includes(t) && this.concrete(t).length);
    const shelves = this.byGroup(rest).map((x) => start(x.key, x.label ?? '', x.types.map(libraryNode)));
    return [...listed.map((t) => start(t, plural(this.label(t)), ids(t), this.concrete(t))), ...shelves].filter((g) => g.ids.length || g.can.length);
  }

  /** The groups the model names: first those of what things are built of, from the widest whole down, then the others by name. */
  groupNames(): string[] {
    const built = uniq(hierarchyOf(this.mm).flatMap((h) => this.mm.types[h.type]!.group || []));
    const all = [...typeGroups(this.mm).keys()];
    return [...built, ...all.filter((x) => !built.includes(x)).sort((a, b) => human(a).localeCompare(human(b)))];
  }

  /** These types under the groups they name, in the order of the groups; those in no group come last, without a name. */
  byGroup(types: string[]): { key: string; label: string | null; types: string[] }[] {
    const of = (name?: string) => types.filter((t) => (this.mm.types[t]!.group || undefined) === name);
    const groups = this.groupNames().map((name) => ({ key: groupNode(name), label: human(name), types: of(name) }));
    return [...groups, { key: '', label: null, types: of() }].filter((x) => x.types.length);
  }

  /** The way down to a node from what it is on, so that it never shows up without its surroundings. */
  trail(id: string): string[] {
    const ref = refOf(id);
    if (ref.kind === 'type') return [ref.name, ...ancestorsOf(this.mm, ref.name)].reverse().map(typeNode);
    if (ref.kind === 'library') return [libraryNode(this.rootOf(ref.name))];
    if (ref.kind !== 'entry' || !this.entries.has(ref.path)) return [id];
    const way = [id];
    const top = (p: string) => this.tops.includes(this.entries.get(p)!.type) && composes(this.mm);
    for (let cur = id; way.length < 10; ) {
      const holds = this.incomingOf(cur).filter((x) => {
        const r = this.mm.relations[x.relation];
        return r?.kind === 'composition' && r.many && !way.includes(x.from) && !top(x.from);
      });
      // What a prototype shares with what is based on it is looked for in the latter.
      const whole = (holds.find((x) => !this.entries.get(x.from)!.abstract) ?? holds[0])?.from;
      const next = whole ?? this.holder(cur);
      if (!next || way.includes(next)) break;
      way.unshift(next);
      cur = next;
    }
    const root = this.rootOf(this.entries.get(way[0]!)!.type);
    return this.listed().includes(root) ? way : [libraryNode(root), ...way];
  }

  // ---------- who sees it ----------

  /** The relation types that limit who sees an entry of a type. */
  limits(type: string): RelationType[] {
    return relationsFrom(this.mm, type).filter((r) => r.condition);
  }
  conditions(path: string): Condition[] {
    const e = this.entries.get(path);
    if (!e) return [];
    const out: Condition[] = this.limits(e.type).flatMap((r) => this.to(path, r.name).map((to) => ({ relation: r.name, to, text: `${this.relationLabel(r)}: ${this.name(to)}` })));
    for (const f of this.fields(e.type)) {
      const v = e.fields[f.name];
      if (!f.condition || v === undefined || v === null || v === '' || v === false) continue;
      const one = (x: unknown) => (f.type === 'date' || f.type === 'datetime' ? shortDate(String(x)) : lower(human(String(x))));
      out.push({ field: f.name, text: v === true ? this.fieldLabel(f) : `${this.fieldLabel(f)}: ${(Array.isArray(v) ? v : [v]).map(one).join(', ')}` });
    }
    return out;
  }

  // ---------- what is built of what ----------

  /**
   * The layers of the model: what is built, its pages, its sections…, named by
   * their types, and then all else by the groups of the model, one under the
   * other. Where nothing is composed, each group is a column.
   */
  layers(): { key: string; label: string | null; types: string[] }[][] {
    const all = this.types();
    if (!composes(this.mm)) return this.byGroup(all).map((x) => [x]);
    const chain = hierarchyOf(this.mm).map((h) => h.type).filter((t) => !this.files(t));
    const frame = (t: string) => this.framed.has(t) || this.frames.has(t);
    const columns: string[][] = [];
    for (const t of chain) {
      const last = columns.at(-1);
      if (last && frame(t) && last.every(frame)) last.push(t);
      else columns.push([t]);
    }
    const within = (t: string, of: string[]) => of.some((x) => isA(this.mm, t, x));
    const out = columns.map((c) => ({ key: c[0]!, label: c.map((t) => plural(this.label(t))).map((l, i) => (i ? lower(l) : l)).join(' and '), types: all.filter((t) => within(t, c)) }));
    return [...out.map((c) => [c]), this.byGroup(all.filter((t) => !within(t, chain)))].filter((c) => c.some((x) => x.types.length));
  }
}
