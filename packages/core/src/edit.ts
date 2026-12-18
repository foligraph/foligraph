/**
 * Structural edits of the content tree, as the Studio's diagrams make them:
 * which types may nest in which, renumbering siblings, moving an entry with
 * every edge to it rewritten, setting an entry's edges, and the metamodel
 * diagram's positions.
 */
import { laidOut, mapBased, pathsAfter } from './based.js';
import { baseName, joinPath, parentPath, type FileSystem } from './fs.js';
import { entryDir, META_FILE, metaJson, stableJson, sortSiblings, validateEntryPath, writeEntry } from './repository.js';
import {
  childTypesOf,
  edgesFromJson,
  fieldsOf,
  hasRoom,
  livesInOwner,
  ownsType,
  type FoligraphConfig,
  type ContentGraph,
  type Edge,
  type EntryMeta,
  type FieldValue,
  type Metamodel,
} from './types.js';

/** Whether an entry of type `parentType` may hold a child of type `childType` ("" is the content root: anything goes that does not live in an owner); an abstract type has no entries to hold. A `prototype` is a pattern for what lives in an owner, and may stand on its own. */
export function canContain(metamodel: Metamodel, parentType: string | null, childType: string, prototype = false): boolean {
  if (metamodel.types[childType]?.abstract) return false;
  if (!prototype && livesInOwner(metamodel, childType)) return !!parentType && ownsType(metamodel, parentType, childType);
  if (!parentType) return true;
  const children = childTypesOf(metamodel, parentType);
  return children === undefined || children.includes(childType);
}

/** The content types an entry of `parentType` may hold, by name. */
export function allowedChildTypes(metamodel: Metamodel, parentType: string | null): string[] {
  return Object.keys(metamodel.types)
    .filter((t) => canContain(metamodel, parentType, t))
    .sort();
}

async function patchMeta(fs: FileSystem, file: string, patch: (meta: EntryMeta) => EntryMeta): Promise<void> {
  const meta = JSON.parse(await fs.readText(file)) as EntryMeta;
  const next = patch(meta);
  await fs.writeText(file, stableJson(metaJson({ ...next, relations: edgesFromJson(next.relations) })));
}

/**
 * Sets an entry's edges of one relation type (an empty list removes them)
 * and returns the written meta.json. The edges are checked by the
 * validator, as fields are; this only writes them.
 */
export async function setEdges(fs: FileSystem, config: FoligraphConfig, graph: ContentGraph, path: string, relation: string, edges: Edge[]): Promise<string> {
  const entry = graph.get(path);
  if (!entry) throw new Error(`Entry "${path}" does not exist`);
  const relations = { ...entry.relations };
  if (edges.length) relations[relation] = edges;
  else delete relations[relation];
  const file = joinPath(entryDir(config, path), META_FILE);
  await fs.writeText(file, stableJson(metaJson({ ...entry, relations })));
  entry.relations = relations;
  return file;
}

/**
 * Gives an entry that its owner only has from its base a file of its own, so
 * that something in it can differ; the ones it is in get theirs first.
 * `graph`: the effective one. Returns the files written: none, where it has one.
 */
export async function makeOwn(fs: FileSystem, config: FoligraphConfig, graph: ContentGraph, path: string): Promise<string[]> {
  const e = graph.get(path);
  if (!e?.echo || (await fs.exists(joinPath(entryDir(config, path), META_FILE)))) return [];
  const before = await makeOwn(fs, config, graph, parentPath(path));
  return [...before, ...(await writeEntry(fs, config, { path, type: e.type, basedOn: e.basedOn!, fields: {}, body: '', relations: {} }))];
}

/** The entries with an edge of `relation` to `path`, with the edges' properties: the inverse, read from the targets' side. */
export function incomingEdges(graph: ContentGraph, path: string, relation?: string): { from: string; relation: string; props?: Record<string, FieldValue> }[] {
  const out: { from: string; relation: string; props?: Record<string, FieldValue> }[] = [];
  for (const e of [...graph.values()].sort((a, b) => a.path.localeCompare(b.path))) {
    for (const [name, edges] of Object.entries(e.relations ?? {})) {
      if (relation && name !== relation) continue;
      for (const edge of edges) if (edge.to === path) out.push(edge.props ? { from: e.path, relation: name, props: edge.props } : { from: e.path, relation: name });
    }
  }
  return out;
}

/**
 * Renumbers the children of `parent` ("" for the root entries) as `ordered`
 * lists them: "order" 1, 2, 3... Writes only the meta.json files whose order
 * changes and returns them.
 */
export async function reorderChildren(fs: FileSystem, config: FoligraphConfig, graph: ContentGraph, parent: string, ordered: string[]): Promise<string[]> {
  const siblings = parent ? (graph.get(parent)?.children ?? []) : [...graph.keys()].filter((p) => !p.includes('/'));
  const set = new Set(siblings);
  if (ordered.length !== set.size || ordered.some((p) => !set.has(p))) {
    throw new Error(`The new order must list every child of "${parent || '(root)'}" once`);
  }
  const files: string[] = [];
  for (const [i, path] of ordered.entries()) {
    const entry = graph.get(path)!;
    if (entry.order === i + 1) continue;
    const file = joinPath(entryDir(config, path), META_FILE);
    await patchMeta(fs, file, (m) => ({ ...m, order: i + 1 }));
    entry.order = i + 1;
    files.push(file);
  }
  if (parent) graph.get(parent)!.children = sortSiblings(siblings, graph);
  return files;
}

/** The siblings of `path`, in their order, with `path` placed at `index`. */
export function placeAt(siblings: string[], path: string, index: number): string[] {
  const rest = siblings.filter((p) => p !== path);
  const at = Math.max(0, Math.min(index, rest.length));
  return [...rest.slice(0, at), path, ...rest.slice(at)];
}

const remap = (value: string, from: string, to: string) =>
  value === from ? to : value.startsWith(from + '/') ? to + value.slice(from.length) : value;

export interface MoveResult {
  /** The entry's new path. */
  path: string;
  /** Files and folders written or removed: give them all to the commit. */
  files: string[];
  /** Entries whose edges (or old-format reference fields) were rewritten, by their new path. */
  rewritten: string[];
}

/**
 * Moves an entry's folder, with its descendants, under `toParent` ("" for
 * the root) and rewrites every edge (and old-format reference field) that
 * points at it or at one of its descendants. With `index`, the entry is placed at that position
 * among its new siblings (the siblings are renumbered).
 *
 * Refuses a move into the entry itself or one of its descendants, a move
 * the new parent's type does not allow, and a name that is taken.
 */
export async function moveEntry(
  fs: FileSystem,
  config: FoligraphConfig,
  metamodel: Metamodel,
  graph: ContentGraph,
  from: string,
  toParent: string,
  options: { name?: string; index?: number } = {},
): Promise<MoveResult> {
  const entry = graph.get(from);
  if (!entry) throw new Error(`Entry "${from}" does not exist`);
  if (toParent === from || toParent.startsWith(from + '/')) throw new Error(`"${from}" cannot be moved into itself`);
  const parentEntry = toParent ? graph.get(toParent) : null;
  if (toParent && !parentEntry) throw new Error(`Entry "${toParent}" does not exist`);
  if (!canContain(metamodel, parentEntry?.type ?? null, entry.type, entry.abstract)) {
    throw new Error(parentEntry ? `A ${parentEntry.type} cannot hold a ${entry.type}` : `A ${entry.type} cannot stand on its own: it lives only in the entry it belongs to`);
  }
  if (parentEntry && !parentEntry.children.includes(from) && !hasRoom(graph, metamodel, toParent, entry.type)) {
    throw new Error(`"${toParent}" already holds a ${entry.type}, and may hold one only`);
  }
  const name = options.name ?? baseName(from);
  const to = toParent ? `${toParent}/${name}` : name;
  validateEntryPath(to);
  const files: string[] = [];
  // What others hold because of it goes by its name, so that links to that follow too.
  const now = pathsAfter(laidOut(new Map(graph), metamodel), from, to);

  if (to !== from) {
    if (graph.has(to) || (await fs.exists(entryDir(config, to)))) throw new Error(`Entry "${to}" already exists`);
    // Copy the folder tree (index.md and meta.json files are text), then remove the old one.
    const copy = async (src: string, dst: string) => {
      await fs.mkdir(dst);
      for (const item of await fs.list(src)) {
        const s = joinPath(src, item.name);
        const d = joinPath(dst, item.name);
        if (item.kind === 'directory') await copy(s, d);
        else await fs.writeText(d, await fs.readText(s));
      }
    };
    await copy(entryDir(config, from), entryDir(config, to));
    await fs.remove(entryDir(config, from));
    files.push(entryDir(config, from), entryDir(config, to));

    // Re-key the graph.
    const moved = [...graph.keys()].filter((p) => p === from || p.startsWith(from + '/'));
    for (const old of moved) {
      const e = graph.get(old)!;
      graph.delete(old);
      e.path = remap(old, from, to);
      e.children = e.children.map((c) => remap(c, from, to));
      graph.set(e.path, e);
    }
    const oldParent = parentPath(from);
    if (oldParent && graph.has(oldParent)) graph.get(oldParent)!.children = graph.get(oldParent)!.children.filter((c) => c !== from);
    if (parentEntry) parentEntry.children = sortSiblings([...parentEntry.children, to], graph);
  }

  // Rewrite references to the moved subtree.
  const rewritten: string[] = [];
  if (to !== from) {
    for (const e of graph.values()) {
      let changed = false;
      const relations: Record<string, Edge[]> = {};
      for (const [name, edges] of Object.entries(e.relations ?? {})) {
        relations[name] = edges.map((edge) => {
          const n = now(edge.to);
          if (n === edge.to) return edge;
          changed = true;
          return { ...edge, to: n };
        });
      }
      const fields: Record<string, FieldValue> = { ...e.fields };
      for (const f of fieldsOf(metamodel, e.type)) {
        if (f.type !== 'reference') continue;
        const v = fields[f.name];
        if (typeof v === 'string') {
          const n = now(v);
          if (n !== v) ((fields[f.name] = n), (changed = true));
        } else if (Array.isArray(v)) {
          const n = v.map((x) => (typeof x === 'string' ? now(x) : x));
          if (n.some((x, i) => x !== v[i])) ((fields[f.name] = n as FieldValue), (changed = true));
        }
      }
      const based = mapBased(e, now);
      if (!changed && !based) continue;
      Object.assign(e, { fields, relations }, based);
      const file = joinPath(entryDir(config, e.path), META_FILE);
      await fs.writeText(file, stableJson(metaJson(e)));
      rewritten.push(e.path);
      if (!files.some((f) => file === f || file.startsWith(f + '/'))) files.push(file);
    }
  }

  if (options.index !== undefined) {
    const siblings = parentEntry ? parentEntry.children : [...graph.keys()].filter((p) => !p.includes('/'));
    const ordered = placeAt(sortSiblings(siblings, graph), to, options.index);
    for (const f of await reorderChildren(fs, config, graph, toParent, ordered)) {
      if (!files.some((x) => f === x || f.startsWith(x + '/'))) files.push(f);
    }
  }
  return { path: to, files, rewritten };
}

// ---------- the metamodel diagram ----------

export interface DiagramLayout {
  /** Top-left corner of each content type's box, by type name. */
  positions: Record<string, { x: number; y: number }>;
}

/** The metamodel diagram's positions live beside the types folder: model/types → model/diagram.json. */
export function diagramFile(config: FoligraphConfig): string {
  return joinPath(parentPath(config.typesDir), 'diagram.json');
}

export async function readDiagram(fs: FileSystem, config: FoligraphConfig): Promise<DiagramLayout> {
  if (!(await fs.exists(diagramFile(config)))) return { positions: {} };
  try {
    const data = JSON.parse(await fs.readText(diagramFile(config))) as Partial<DiagramLayout>;
    const positions: DiagramLayout['positions'] = {};
    for (const [k, p] of Object.entries(data.positions ?? {})) {
      if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) positions[k] = { x: Math.round(p.x), y: Math.round(p.y) };
    }
    return { positions };
  } catch {
    return { positions: {} };
  }
}

/** Writes the positions (rounded, sorted by type name) and returns the file. */
export async function writeDiagram(fs: FileSystem, config: FoligraphConfig, layout: DiagramLayout): Promise<string> {
  const positions = Object.fromEntries(
    Object.keys(layout.positions)
      .sort()
      .map((k) => [k, { x: Math.round(layout.positions[k]!.x), y: Math.round(layout.positions[k]!.y) }]),
  );
  const file = diagramFile(config);
  await fs.writeText(file, stableJson({ positions }));
  return file;
}
