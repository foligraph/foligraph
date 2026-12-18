/**
 * Domain types of Foligraph, named as in the domain model
 * (Content Authoring, Content Modeling, Content Delivery).
 */

// ---------- Content Modeling ----------

/**
 * The data type of a field. "reference" is the format before relation types
 * (a path among the fields): it is read so that `foligraph migrate relations` can
 * convert it, and reported until then; new fields cannot have it.
 */
export type FieldType =
  | 'text'
  | 'markdown'
  | 'number'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'select'
  | 'reference'
  | 'asset'
  | 'json';

/** The field types a field may be given (not the old "reference"). */
export const FIELD_TYPES: readonly FieldType[] = ['text', 'markdown', 'number', 'boolean', 'date', 'datetime', 'select', 'asset', 'json'];

/** A field of a content type; its value is kept in an entry's meta.json. */
export interface Field {
  name: string;
  type: FieldType;
  label?: string;
  required?: boolean;
  /** A list of values instead of one (reference, asset, text, …). */
  many?: boolean;
  /** select: the allowed values. */
  options?: string[];
  /** Old format, reference fields only: the content types the referenced entries may have. */
  to?: string[];
  /** text: maximum length. */
  maxLength?: number;
  description?: string;
  /** Its value limits who sees the entry, or when (a device, a date): the Studio says it on the entry. */
  condition?: boolean;
  /** What the field is to the entry: the "title" that names it, or the "slug" it is addressed by. One of each in a type, with the types it extends. */
  role?: FieldRole;
}

/** The roles a text field may have. */
export type FieldRole = 'title' | 'slug';
export const FIELD_ROLES: readonly FieldRole[] = ['title', 'slug'];

/** A kind of content entry, stored as model/types/<name>.json. */
export interface ContentType {
  name: string;
  label?: string;
  description?: string;
  /**
   * Its parent: the content type it extends. It takes over the parent's fields,
   * and its relations, and is allowed wherever the parent is.
   * `fields` holds its own fields only: read all of them with `fieldsOf`.
   */
  extends?: string;
  /** Only to be extended (a "Widget"): no entry may have this type itself. */
  abstract?: boolean;
  /** Its own value fields. Its links to other entries are relation types (model/relations). */
  fields: Field[];
  /**
   * Old format: the content types its child entries may have. Now the pairs of
   * the containment relation type say it; read until `foligraph migrate relations`.
   */
  children?: string[];
  /** The group (family) of the type, e.g. "widget": other types allow the whole group with "@widget". */
  group?: string;
  /** How its parts stand: side by side ("row"), or under each other ("column", when neither it nor a type it extends says). Read it with `arrangeOf`. */
  arrange?: Arrange;
  /** Its entry marks the place in a layout where the parts of the page go. Taken over by the types that extend it: read it with `isSlot`. */
  slot?: boolean;
}

/** Where parts stand, not what they look like. */
export type Arrange = 'row' | 'column';
export const ARRANGES: readonly Arrange[] = ['row', 'column'];

/** Which content types a relation type may join: a source of a `from` type may point at a target of a `to` type of the same pair. */
export interface RelationPair {
  /** Content type names (each with the types that extend it), "@<group>" for every type of a group, or "*" for any type. */
  from: string[];
  to: string[];
  /** Containment only: false lets an entry hold one child of these target types at most. A metamodel has one containment, so each pair says how many; other relation types say it for themselves. */
  many?: boolean;
  /** Containment only: an entry has to hold a child of these target types. */
  required?: boolean;
}

/**
 * A relation type of the metamodel, stored as model/relations/<name>.json: a
 * typed, named link between content entries. Its edges are kept in the source
 * entry's meta.json under "relations". The one relation type of kind
 * "containment" is the folder tree: its edges are the child folders. One of
 * kind "composition" says what a source is made of, in order: its targets are
 * parts, which other entries may have as parts too; no entry may be a part of
 * itself, however far down.
 */
export interface RelationType {
  name: string;
  label?: string;
  description?: string;
  /** "containment": the folder tree (at most one such type); "composition": the targets are parts of the source, and may be shared; omitted: a reference between entries. */
  kind?: 'containment' | 'composition';
  /**
   * Composition: where its targets stand. The name of the relation of the same
   * source that names what they go into: the sections of a page go "into" its
   * "layout", at the place marked there (`slot`). Omitted: in the source itself.
   */
  into?: string;
  /** The pairs of content types it may join. */
  allow: RelationPair[];
  /** A source may have more than one target (a list, in its order). Containment: always, unless a pair says otherwise. */
  many?: boolean;
  /** Every entry of a source type must have one. */
  required?: boolean;
  /** Its name read from the target, e.g. "posts" for "author": views can follow it backwards. */
  inverse?: string;
  /** How it reads from the target, as `label` does from the source: "Contains" and "Part of". Shown to people only; several relation types may read the same. */
  inverseLabel?: string;
  /** Its targets limit who sees the source (an audience, a market): the Studio's page drawing labels the source with them. */
  condition?: boolean;
  /** Properties an edge may carry, defined like fields. */
  props?: Field[];
}

/** The types `name` extends, nearest first; a circle (an error the checks report) is followed once. */
export function ancestorsOf(metamodel: Metamodel, name: string): string[] {
  const out: string[] = [];
  for (let p = metamodel.types[name]?.extends; p && p !== name && !out.includes(p); p = metamodel.types[p]?.extends) out.push(p);
  return out;
}

/** Whether a content type is `base` or extends it, directly or through others. */
export function isA(metamodel: Metamodel, name: string, base: string): boolean {
  return name === base || ancestorsOf(metamodel, name).includes(base);
}

/** The content types that extend `base`, directly or through others, in the metamodel's order. */
export function subtypesOf(metamodel: Metamodel, base: string): string[] {
  return Object.keys(metamodel.types).filter((t) => t !== base && isA(metamodel, t, base));
}

/** All the fields of a content type: those of its ancestors first (the farthest one's first), then its own. */
export function fieldsOf(metamodel: Metamodel, name: string): Field[] {
  const out: Field[] = [];
  for (const t of [name, ...ancestorsOf(metamodel, name)].reverse()) {
    for (const f of metamodel.types[t]?.fields ?? []) if (!out.some((x) => x.name === f.name)) out.push(f);
  }
  return out;
}

/** The field of an entry of `type` with a role: the one that names it, or its slug; null: there is none. */
export function fieldWithRole(metamodel: Metamodel, type: string, role: FieldRole): Field | null {
  return fieldsOf(metamodel, type).find((f) => f.role === role) ?? null;
}

/** How the parts of an entry of `type` stand: as the type says, else the nearest type it extends. */
export function arrangeOf(metamodel: Metamodel, type: string): Arrange {
  return [type, ...ancestorsOf(metamodel, type)].map((t) => metamodel.types[t]?.arrange).find((a) => a) ?? 'column';
}

/** Whether an entry of `type` marks where in a layout the parts of the page go. */
export function isSlot(metamodel: Metamodel, type: string): boolean {
  return [type, ...ancestorsOf(metamodel, type)].some((t) => metamodel.types[t]?.slot);
}

/** Whether an entry is such a place, or has one among its parts, however far down. */
export function hasSlot(graph: ContentGraph, metamodel: Metamodel, path: string, seen = new Set<string>()): boolean {
  const e = graph.get(path);
  if (!e || seen.has(path)) return false;
  seen.add(path);
  if (isSlot(metamodel, e.type)) return true;
  const parts = Object.values(metamodel.relations ?? {}).filter((r) => r.kind === 'composition' && r.many).flatMap((r) => (e.relations?.[r.name] ?? []).map((x) => x.to));
  return [...parts, ...e.children].some((p) => hasSlot(graph, metamodel, p, seen));
}

/** Whether a pair end (a type's name, "@<group>" or "*") stands for `type`. */
function endIs(metamodel: Metamodel, end: string, type: string): boolean {
  if (end === '*') return true;
  return end.startsWith('@') ? metamodel.types[type]?.group === end.slice(1) : isA(metamodel, type, end);
}

/** The names a relation pair end stands for: a type with those that extend it, "@group" expanded; null for "*" (any type). */
export function expandEnd(metamodel: Metamodel, names: string[]): string[] | null {
  const out: string[] = [];
  for (const c of names) {
    if (c === '*') return null;
    const list = c.startsWith('@') ? Object.values(metamodel.types).filter((t) => t.group === c.slice(1)).map((t) => t.name) : [c, ...subtypesOf(metamodel, c)];
    for (const n of list) if (!out.includes(n)) out.push(n);
  }
  return out;
}

/** The containment relation type of the metamodel (the folder tree), if it has one. */
export function containmentOf(metamodel: Metamodel): RelationType | undefined {
  return Object.values(metamodel.relations ?? {}).find((r) => r.kind === 'containment');
}

/** Whether what an entry of type `holder` holds of type `type` is its own: the containment names the type there. A folder that may hold anything ("*") only files what is in it. */
export function ownsType(metamodel: Metamodel, holder: string, type: string): boolean {
  return !!containmentOf(metamodel)?.allow.some((p) => p.from.some((end) => endIs(metamodel, end, holder)) && p.to.some((end) => end !== '*' && endIs(metamodel, end, type)));
}

/**
 * Whether entries of a type stand only in the entry they belong to: another
 * type holds them as its own, and no other relation leads to them. A type
 * that only its own kind holds (a page in a page) begins somewhere, and a
 * folder files: both may stand on their own.
 */
export function livesInOwner(metamodel: Metamodel, type: string): boolean {
  const c = containmentOf(metamodel);
  if (!c || c.allow.some((p) => p.to.includes('*') && p.from.some((end) => endIs(metamodel, end, type)))) return false;
  const kin = (t: string) => isA(metamodel, t, type) || isA(metamodel, type, t);
  if (!Object.keys(metamodel.types).some((t) => !kin(t) && ownsType(metamodel, t, type))) return false;
  return !Object.values(metamodel.relations).some((r) => r !== c && r.allow.some((p) => p.to.some((end) => endIs(metamodel, end, type))));
}

/** The entry that `path` belongs to: the one whose folder it is in, where that one holds it as its own; null: it stands on its own. */
export function ownerOf(graph: ContentGraph, metamodel: Metamodel, path: string): string | null {
  const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
  const [holder, entry] = [graph.get(parent), graph.get(path)];
  return holder && entry && ownsType(metamodel, holder.type, entry.type) ? parent : null;
}

/** The pairs of the containment that say how many children of their types an entry of type `holder` holds, each with those children. */
export function heldByPair(graph: ContentGraph, metamodel: Metamodel, holder: string): { pair: RelationPair; children: string[] }[] {
  const entry = graph.get(holder);
  if (!entry) return [];
  return (containmentOf(metamodel)?.allow ?? [])
    .filter((p) => (p.many === false || p.required) && p.from.some((end) => endIs(metamodel, end, entry.type)))
    .map((pair) => ({ pair, children: entry.children.filter((c) => graph.has(c) && pair.to.some((end) => endIs(metamodel, end, graph.get(c)!.type))) }));
}

/** Whether the entry `holder` can hold one more child of a type: no pair that lets it hold one only is used up. */
export function hasRoom(graph: ContentGraph, metamodel: Metamodel, holder: string, type: string): boolean {
  return !heldByPair(graph, metamodel, holder).some(({ pair, children }) => pair.many === false && children.length > 0 && pair.to.some((end) => endIs(metamodel, end, type)));
}

/** The types a relation lets an entry of `fromType` point at; undefined = any type, [] = none (the relation does not start there). */
export function targetTypesOf(metamodel: Metamodel, relation: RelationType, fromType: string): string[] | undefined {
  const out: string[] = [];
  for (const pair of relation.allow) {
    if (!pair.from.some((end) => endIs(metamodel, end, fromType))) continue;
    const to = expandEnd(metamodel, pair.to);
    if (to === null) return undefined;
    for (const t of to) if (!out.includes(t)) out.push(t);
  }
  return out;
}

/** Whether a relation may start at an entry of `fromType`. */
export function relationStartsAt(metamodel: Metamodel, relation: RelationType, fromType: string): boolean {
  return relation.allow.some((pair) => pair.from.some((end) => endIs(metamodel, end, fromType)));
}

/** The relation types (not containment) an entry of `typeName` may have edges of, by name. */
export function relationsFrom(metamodel: Metamodel, typeName: string): RelationType[] {
  return Object.values(metamodel.relations ?? {})
    .filter((r) => r.kind !== 'containment' && relationStartsAt(metamodel, r, typeName))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * The content types an entry of `typeName` may hold, with "@<group>" expanded
 * to the group's types (in the metamodel's order); undefined = any type. Said
 * by the containment relation type's pairs (none starting at the type: no
 * children); a metamodel without one (the old format) uses the types' lists.
 */
export function childTypesOf(metamodel: Metamodel, typeName: string): string[] | undefined {
  const containment = containmentOf(metamodel);
  if (containment) {
    if (!relationStartsAt(metamodel, containment, typeName)) return [];
    return targetTypesOf(metamodel, containment, typeName);
  }
  const children = metamodel.types[typeName]?.children;
  if (children === undefined) return undefined;
  return expandEnd(metamodel, children) ?? undefined;
}

/** The composition relation types an entry of `typeName` may have parts by, those with a list of parts first. */
export function compositionsFrom(metamodel: Metamodel, typeName: string): RelationType[] {
  return relationsFrom(metamodel, typeName)
    .filter((r) => r.kind === 'composition')
    .sort((a, b) => Number(!!b.many) - Number(!!a.many));
}

/** The groups of the metamodel, each with its types, in the order they first appear. */
export function typeGroups(metamodel: Metamodel): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const t of Object.values(metamodel.types)) if (t.group) groups.set(t.group, [...(groups.get(t.group) ?? []), t.name]);
  return groups;
}

/** The content metamodel of a repository: a graph of content types (nodes) and relation types (edges), by name. */
export interface Metamodel {
  types: Record<string, ContentType>;
  relations: Record<string, RelationType>;
}

// ---------- Content Authoring ----------

export type FieldValue = string | number | boolean | null | FieldValue[] | { [k: string]: FieldValue };

/** An edge as meta.json keeps it: the target's path, or {"to": path, ...properties}. */
export type EdgeJson = string | ({ to: string } & Record<string, FieldValue>);

/** What an entry does with the targets of a relation that come from its base. */
export interface Override {
  /** Targets of the base that this entry leaves out. */
  hide?: string[];
  /** A target of the base → the entry's own target that stands in its place. */
  replace?: Record<string, string>;
  /** An own target → the target of the base it stands after; "" is before the first. Without it, it stands at the end. */
  after?: Record<string, string>;
}

/** What the entries based on this one may not change. */
export interface Locked {
  /** Field names; "body" is the text. */
  fields?: string[];
  /** Relation name → targets. */
  relations?: Record<string, string[]>;
}

/** What an entry says of the entry it is based on, and of those based on it. */
export interface Based {
  /** The entry that everything not said here comes from. */
  basedOn?: string;
  /** Only a base for others: an application does not get it. */
  abstract?: boolean;
  /** By relation type name. */
  overrides?: Record<string, Override>;
  locked?: Locked;
}

/** meta.json of a content entry. One that is based on another holds only what differs. */
export interface EntryMeta extends Based {
  type: string;
  /** Position among its siblings: ordered children come first, by order, then the others by name. */
  order?: number;
  fields: Record<string, FieldValue>;
  /** Its edges, by relation type name: the targets in order. */
  relations?: Record<string, EdgeJson[]>;
}

/** One edge of an entry: its target, and the properties its relation type defines. */
export interface Edge {
  to: string;
  props?: Record<string, FieldValue>;
}

/** Edges read from meta.json ("relations"): strings and {to, ...props} alike; anything else is left out. */
export function edgesFromJson(json: unknown): Record<string, Edge[]> {
  const out: Record<string, Edge[]> = {};
  if (!json || typeof json !== 'object' || Array.isArray(json)) return out;
  for (const [name, list] of Object.entries(json as Record<string, unknown>)) {
    if (!Array.isArray(list)) continue;
    const edges: Edge[] = [];
    for (const item of list) {
      if (typeof item === 'string') edges.push({ to: item });
      else if (item && typeof item === 'object' && typeof (item as { to?: unknown }).to === 'string') {
        const { to, ...props } = item as { to: string } & Record<string, FieldValue>;
        edges.push(Object.keys(props).length ? { to, props } : { to });
      }
    }
    out[name] = edges;
  }
  return out;
}

/** Edges as meta.json keeps them: a path, or {to, ...props} for an edge with properties; empty lists left out, names sorted. */
export function edgesToJson(relations: Record<string, Edge[]>): Record<string, EdgeJson[]> | undefined {
  const names = Object.keys(relations)
    .filter((n) => relations[n]!.length)
    .sort();
  if (!names.length) return undefined;
  return Object.fromEntries(names.map((n) => [n, relations[n]!.map((e) => (e.props && Object.keys(e.props).length ? { to: e.to, ...e.props } : e.to))]));
}

/** One node of the content tree: a folder with index.md and meta.json. Its path is its identity. */
export interface ContentEntry extends Based {
  /** Path relative to the content folder, e.g. "blog/post-1". The root entries have no slash. */
  path: string;
  type: string;
  fields: Record<string, FieldValue>;
  /** The Markdown body (index.md). */
  body: string;
  /** Its edges (meta.json "relations"), by relation type name. */
  relations: Record<string, Edge[]>;
  /** Paths of the child entries (the containment relation): by "order", then by folder name. */
  children: string[];
  /** Position among its siblings (meta.json "order"). */
  order?: number;
  /** Only in an effective graph, for an entry based on another: what of it comes from where. */
  taken?: Taken;
  /** Only in an effective graph: entries that are read with this one, as a change of them changes it. */
  reads?: string[];
  /** Only in an effective graph: it has no file. Its owner holds it because its own base holds what this one is based on. */
  echo?: true;
}

/** For each thing an entry has from its base, the entry that says it. */
export interface Taken {
  /** By field name; "body" is the text. */
  fields: Record<string, string>;
  /** By relation type name, then by target. */
  relations: Record<string, Record<string, string>>;
  /** The child entries that are there because the base holds what they are based on. */
  children?: Record<string, string>;
  /** What may not be changed here, with the entry that locks it. */
  locks: { fields: Record<string, string>; relations: Record<string, Record<string, string>> };
}

/** The content graph: every entry by path. */
export type ContentGraph = Map<string, ContentEntry>;

// ---------- Content Delivery ----------

export interface VariantDefinition {
  /** Fields this variant holds; omitted = the view's fields. */
  fields?: string[];
  /** Child depth of this variant, or how many steps it follows; omitted = the view's depth. */
  depth?: number;
  /** Relations this variant follows; omitted = the view's relations. */
  relations?: string[];
}

export type FragmentStrategy =
  | { by: 'subtree' }
  | { by: 'depth' }
  | { by: 'fields'; groups: Record<string, string[]> };

/**
 * What an entry must be for a view to keep it. One of `type`, `field` and
 * `relation` names what is looked at (a relation by its name or inverse name;
 * its values are the paths it leads to). With neither `is` nor `contains` it
 * asks whether there is any value at all.
 */
export interface Rule {
  /** The entry is of this content type, or of one that extends it. */
  type?: string;
  /** A field's name; "body" is the text of index.md. */
  field?: string;
  relation?: string;
  is?: string | number | boolean;
  /** The text is in the value, whatever the case. */
  contains?: string;
  /** Turns the rule round. */
  not?: boolean;
}

/** One step of a view: from every entry kept so far along a relation. */
export interface ViewStep {
  /** A relation type's name, an inverse name, or the containment ("children" is its old name). */
  relation: string;
  /** Follow the relation again from what it reaches, all the way: the sections in sections. */
  deep?: true;
  /** Every rule must hold. An entry left out of a deep step gives its place to what it holds. */
  where?: Rule[];
  /** The fields of the entries of this step; omitted = every field. */
  fields?: string[];
  follow?: ViewStep[];
}

/**
 * A view per query, kept as views/<name>.json: a fragment of the graph. It
 * starts at the root, keeps what passes "where" and follows the steps of
 * "follow". The older format has "relations" and "depth" instead of steps.
 */
export interface ViewDefinition {
  name: string;
  /** What people call it. */
  title?: string;
  description?: string;
  /** The root: one entry path, or every entry of a content type (a collection). */
  root: { entry: string } | { type: string };
  /** Rules on the entries it starts at. */
  where?: Rule[];
  /** The steps from there; [] = only the start. */
  follow?: ViewStep[];
  /**
   * Older format: the relations to follow: relation type names (the containment one is the
   * child entries; "children" is its old name) and inverse names (backwards).
   */
  relations?: string[];
  /** Older format: how many levels of children to include below the root (0 = the root only). */
  depth?: number;
  /** Older format: how many levels of references to embed inside each other (default 1). */
  referenceDepth?: number;
  /**
   * Older format: how many levels of a followed reference's child entries to embed with it
   * (default 0: only its fields), for every reference or per reference field,
   * e.g. { "layout": 6, "block": 8 }. A page's layout or a reused block is a subtree.
   */
  referenceChildren?: number | Record<string, number>;
  /** The fields to include (with steps: of the start); omitted = every field. "body" names the index.md body. */
  fields?: string[];
  /** Named variants; "full" is always built. */
  variants?: Record<string, VariantDefinition>;
  /** How the full tree is split into fragments. */
  fragments?: FragmentStrategy[];
}

/** One node of a denormalized tree. */
export interface ViewNode {
  path: string;
  type: string;
  fields: Record<string, unknown>;
  body?: string;
  /** The followed relations: the embedded target (one), or the targets in order (many, and inverse names). */
  relations?: Record<string, unknown>;
  /** The properties of the edge this node was embedded through. */
  edge?: Record<string, unknown>;
  children?: ViewNode[];
}

/** The denormalized document of a view: one tree, or a list of trees for a type root. */
export type ViewDocument = ViewNode | ViewNode[];

export interface FragmentInfo {
  id: string;
  /**
   * subtree: one child subtree of the root (or one item of a collection);
   * depth: every node of one level; fields: one field group of every node;
   * structure: the tree's paths and types without fields (to compose field groups).
   */
  kind: 'subtree' | 'depth' | 'fields' | 'structure';
  /** subtree: the path of the fragment's root; depth: the level; fields: the group name. */
  at: string | number;
  /** Object key of the fragment file, relative to the prefix. */
  object: string;
}

/**
 * The index of a built view: its variants and fragments, read first for a
 * selective fetch. It does not name its Publication, so an unchanged view's
 * manifest is the same object in every Publication.
 */
export interface ViewManifest {
  view: string;
  /** "entry": one tree; "collection": a list of trees (a content-type root). */
  shape: 'entry' | 'collection';
  /** The root node without its children (entry shape), for composing subtree fragments. */
  root?: ViewNode;
  /** Variant name -> object key. */
  variants: Record<string, string>;
  fragments: FragmentInfo[];
}

/** A depth fragment: the nodes of one level, each naming its parent. */
export interface DepthFragment {
  level: number;
  nodes: (Omit<ViewNode, 'children'> & { parent?: string })[];
}

/** A field-group fragment: the group's fields of every node, by path. */
export interface FieldsFragment {
  group: string;
  fields: Record<string, Record<string, unknown>>;
  /** The relations the group names (by relation or inverse name), by path; omitted when it names none. */
  relations?: Record<string, Record<string, unknown>>;
}

/** The structure fragment: the tree's shape without fields. */
export interface StructureNode {
  path: string;
  type: string;
  children?: StructureNode[];
}

/** The "current" pointer of a prefix: the active Publication with its view index. */
export interface PublicationPointer {
  /**
   * The format of the Publication (PUBLICATION_FORMAT when it was written). Readers refuse a
   * format they do not know; a pointer without it is format 1, written before the field existed.
   */
  format?: number;
  publication: string;
  branch: string;
  commit: string;
  createdAt: string;
  /** View name -> its manifest object key and its variants' object keys. */
  views: Record<string, { manifest: string; variants: Record<string, string> }>;
}

// ---------- Findings (Check Run) ----------

export type Severity = 'error' | 'warning';

export interface Finding {
  code: string;
  severity: Severity;
  message: string;
  /** Content entry path, if the finding is about an entry. */
  entry?: string;
  /** Field name, if the finding is about a field. */
  field?: string;
  /** Repository-relative file, if the finding is about a file. */
  file?: string;
  /** View name, if the finding is about a view definition. */
  view?: string;
  /** Relation type name, if the finding is about a relation type or an entry's edges. */
  relation?: string;
  /** JSON pointer inside the file, for schema errors. */
  pointer?: string;
}

// ---------- Repository configuration ----------

export interface FoligraphConfig {
  contentDir: string;
  typesDir: string;
  /** The relation types' folder; default: "relations" beside the types folder (model/relations). */
  relationsDir?: string;
  viewsDir: string;
  assets?: {
    /** s3://bucket/prefix, or a folder: file:///path or a path relative to the repository. */
    store?: string;
    /** Days an unreferenced upload is kept by the asset cleanup. */
    gracePeriodDays?: number;
  };
  publish?: {
    /** e.g. s3://bucket/prefix or file:///path */
    target?: string;
    /** Build and publish change branches under preview/<change>/. */
    preview?: boolean;
  };
  /** The prefix of change branches (default "change/"). */
  branchPrefix?: string;
  /** The published branch (default "main"). */
  mainBranch?: string;
}

export const DEFAULT_CONFIG: FoligraphConfig = {
  contentDir: 'content',
  typesDir: 'model/types',
  viewsDir: 'views',
  assets: { gracePeriodDays: 7 },
  publish: { preview: false },
  branchPrefix: 'change/',
  mainBranch: 'main',
};
