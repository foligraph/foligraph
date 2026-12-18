/**
 * View Resolver: resolves a View Definition over the content graph into a
 * denormalized tree (the targets of followed relations embedded), its variants and its
 * Fragments, and records which entries the view read (for incremental builds).
 */
import { deliveredGraph } from './based.js';
import { resolveSteps, variantSteps } from './steps.js';
import { containmentOf, isA } from './types.js';
import type {
  ContentGraph,
  DepthFragment,
  FieldsFragment,
  FieldValue,
  Metamodel,
  RelationType,
  StructureNode,
  ViewDefinition,
  ViewDocument,
  ViewNode,
  ViewStep,
} from './types.js';

export interface ResolveOptions {
  fields?: string[];
  /** The steps of a view written as steps; the options below are then not read. */
  follow?: ViewStep[];
  depth: number;
  /** Relation type names, inverse names, and the containment ("children" is its old name). */
  relations: string[];
  referenceDepth: number;
  /** Levels of an embedded entry's children to embed with it, for all or per relation name. */
  referenceChildren?: number | Record<string, number>;
}

export interface Resolution {
  document: ViewDocument;
  /** Every entry path the resolution read. */
  deps: Set<string>;
}

/** A target that could not be embedded: a cycle, the depth limit or a missing entry. */
export interface ReferenceStub {
  $ref: string;
  missing?: true;
}

export function variantOptions(view: ViewDefinition, variant = 'full'): ResolveOptions {
  const base: ResolveOptions = {
    fields: view.fields,
    ...(view.follow ? { follow: view.follow } : {}),
    depth: view.depth ?? 0,
    relations: view.relations ?? [],
    referenceDepth: view.referenceDepth ?? 1,
    referenceChildren: view.referenceChildren ?? 0,
  };
  if (variant === 'full') return base;
  const v = view.variants?.[variant];
  if (!v) throw new Error(`View "${view.name}" has no variant "${variant}"`);
  if (view.follow) return { ...base, fields: v.fields ?? base.fields, follow: variantSteps(view.follow, v.relations, v.depth) };
  return {
    ...base,
    fields: v.fields ?? base.fields,
    depth: v.depth ?? base.depth,
    relations: v.relations ?? base.relations,
  };
}

/** The variant names of a view: "full" first, then the declared ones. */
export function variantNames(view: ViewDefinition): string[] {
  return ['full', ...Object.keys(view.variants ?? {}).filter((n) => n !== 'full')];
}

/** For an inverse name: each target path with the entries pointing at it (by path), and their edges' properties. */
type InverseIndex = Map<string, { from: string; props?: Record<string, FieldValue> }[]>;

function inverseIndex(graph: ContentGraph, relation: string): InverseIndex {
  const index: InverseIndex = new Map();
  for (const e of [...graph.values()].sort((a, b) => a.path.localeCompare(b.path))) {
    for (const edge of e.relations?.[relation] ?? []) {
      const list = index.get(edge.to) ?? [];
      list.push(edge.props ? { from: e.path, props: edge.props } : { from: e.path });
      index.set(edge.to, list);
    }
  }
  return index;
}

/** A view of what applications get: entries with what comes from their base, and without those that are only a base. */
export function resolveView(
  view: ViewDefinition,
  content: ContentGraph,
  metamodel: Metamodel,
  options: ResolveOptions = variantOptions(view),
): Resolution {
  const graph = deliveredGraph(content, metamodel);
  const { document, deps } = resolveOn(view, graph, metamodel, options);
  // What an entry is based on is read with it.
  for (const path of [...deps]) for (const p of graph.get(path)?.reads ?? []) deps.add(p);
  return { document, deps };
}

function resolveOn(view: ViewDefinition, graph: ContentGraph, metamodel: Metamodel, options: ResolveOptions): Resolution {
  if (options.follow) {
    if ('entry' in view.root && !graph.has(view.root.entry)) throw new Error(`View "${view.name}": the root entry "${view.root.entry}" does not exist`);
    const r = resolveSteps({ name: view.name, root: view.root, where: view.where, fields: options.fields, follow: options.follow }, graph, metamodel);
    // One entry gives one tree; left out by the view's own rules, an empty list.
    return { document: 'entry' in view.root && r.nodes[0] ? r.nodes[0] : r.nodes, deps: r.deps };
  }
  const deps = new Set<string>();
  const containment = containmentOf(metamodel)?.name;
  const followChildren = options.relations.some((r) => r === 'children' || r === containment);
  /** The followed relations: forward by name, backward by inverse name. */
  const forward: RelationType[] = [];
  const backward: { name: string; relation: RelationType; index: InverseIndex }[] = [];
  for (const name of options.relations) {
    if (name === 'children' || name === containment) continue;
    const r = metamodel.relations?.[name];
    if (r && r.kind !== 'containment') {
      forward.push(r);
      continue;
    }
    const inv = Object.values(metamodel.relations ?? {}).find((x) => x.inverse === name && x.kind !== 'containment');
    if (inv) backward.push({ name, relation: inv, index: inverseIndex(graph, inv.name) });
  }
  /** The relations not followed: their targets' paths are kept like fields, where the fields wanted include them. */
  const unfollowed = Object.values(metamodel.relations ?? {}).filter((r) => r.kind !== 'containment' && !forward.includes(r));
  const wantedBy = (embedded: boolean) => (name: string) => embedded || !options.fields || options.fields.includes(name);

  const selectFields = (path: string, embedded: boolean): { fields: Record<string, unknown>; body?: string } => {
    const entry = graph.get(path)!;
    const out: Record<string, unknown> = {};
    const wanted = wantedBy(embedded);
    for (const [name, value] of Object.entries(entry.fields)) if (wanted(name)) out[name] = value;
    const body = !embedded && wanted('body') ? entry.body : undefined;
    return body !== undefined ? { fields: out, body } : { fields: out };
  };

  /**
   * The relations of an entry: a followed one gives the embedded target (one)
   * or targets (many); one not followed gives the target's path (or paths)
   * where the wanted fields name it (every field: all of them).
   */
  const followRelations = (path: string, ancestors: string[], embedded: boolean): Record<string, unknown> | undefined => {
    const entry = graph.get(path)!;
    const out: Record<string, unknown> = {};
    const wanted = wantedBy(embedded);
    for (const r of unfollowed) {
      const edges = entry.relations?.[r.name];
      if (!edges?.length || !wanted(r.name)) continue;
      out[r.name] = r.many ? edges.map((e) => e.to) : edges[0]!.to;
    }
    for (const r of forward) {
      const edges = entry.relations?.[r.name];
      if (!edges?.length) continue;
      const embedded = edges.map((e) => embed(e.to, ancestors, r.name, e.props));
      out[r.name] = r.many ? embedded : embedded[0];
    }
    for (const b of backward) {
      const sources = b.index.get(path);
      if (!sources?.length) continue;
      out[b.name] = sources.map((s) => embed(s.from, ancestors, b.name, s.props));
    }
    return Object.keys(out).length ? out : undefined;
  };

  const childLevels = (relation: string) => {
    const rc = options.referenceChildren ?? 0;
    return typeof rc === 'number' ? rc : (rc[relation] ?? 0);
  };

  /** One embedded entry: its fields, its own followed relations (to referenceDepth), and the edge's properties. */
  const embed = (target: string, ancestors: string[], relation: string, props?: Record<string, FieldValue>): ViewNode | ReferenceStub => {
    const stub = (s: ReferenceStub): ReferenceStub => (props ? ({ ...s, edge: props } as ReferenceStub) : s);
    if (!graph.has(target)) return stub({ $ref: target, missing: true });
    const refLevel = ancestors.filter((a) => a.startsWith('ref:')).length;
    if (refLevel >= options.referenceDepth || ancestors.includes('ref:' + target)) return stub({ $ref: target });
    deps.add(target);
    const entry = graph.get(target)!;
    const chain = [...ancestors, 'ref:' + target];
    const node: ViewNode = { path: target, type: entry.type, fields: selectFields(target, true).fields };
    // A part is drawn where it is embedded: it comes with its text.
    if (entry.body && metamodel.relations?.[relation]?.kind === 'composition') node.body = entry.body;
    const rel = followRelations(target, chain, true);
    if (rel) node.relations = rel;
    if (props) node.edge = props;
    const levels = childLevels(relation);
    if (levels > 0 && entry.children.length) node.children = embedChildren(target, 1, levels, chain);
    return node;
  };

  /** The children of an embedded entry: every field and the body, down to `levels`. */
  const embedChildren = (path: string, level: number, levels: number, chain: string[]): ViewNode[] =>
    graph
      .get(path)!
      .children.filter((c) => graph.has(c))
      .map((c) => {
        deps.add(c);
        const child = graph.get(c)!;
        const node: ViewNode = { path: c, type: child.type, fields: selectFields(c, true).fields };
        if (child.body) node.body = child.body;
        const rel = followRelations(c, chain, true);
        if (rel) node.relations = rel;
        if (level < levels && child.children.length) node.children = embedChildren(c, level + 1, levels, chain);
        return node;
      });

  const buildNode = (path: string, level: number): ViewNode => {
    deps.add(path);
    const entry = graph.get(path)!;
    const { fields, body } = selectFields(path, false);
    const node: ViewNode = { path, type: entry.type, fields };
    if (body !== undefined) node.body = body;
    const rel = followRelations(path, [path], false);
    if (rel) node.relations = rel;
    if (followChildren && level < options.depth && entry.children.length) {
      node.children = entry.children.filter((c) => graph.has(c)).map((c) => buildNode(c, level + 1));
    }
    return node;
  };

  let document: ViewDocument;
  if ('entry' in view.root) {
    const root = view.root.entry;
    deps.add(root);
    if (!graph.has(root)) throw new Error(`View "${view.name}": the root entry "${root}" does not exist`);
    document = buildNode(root, 0);
  } else {
    const type = view.root.type;
    document = [...graph.values()]
      .filter((e) => isA(metamodel, e.type, type))
      .sort((a, b) => a.path.localeCompare(b.path))
      .map((e) => buildNode(e.path, 0));
  }
  return { document, deps };
}

// ---------- fragments ----------

function withoutChildren(node: ViewNode): ViewNode {
  const { children: _children, ...rest } = node;
  return rest;
}

/** Subtree fragments: each child subtree of the root, or each item of a collection. */
export function subtreeFragments(doc: ViewDocument): { at: string; node: ViewNode }[] {
  const items = Array.isArray(doc) ? doc : (doc.children ?? []);
  return items.map((node) => ({ at: node.path, node }));
}

/** Depth fragments: every node of each level, naming its parent. */
export function depthFragments(doc: ViewDocument): DepthFragment[] {
  const levels: DepthFragment[] = [];
  const visit = (node: ViewNode, level: number, parent?: string) => {
    levels[level] ??= { level, nodes: [] };
    const flat: DepthFragment['nodes'][number] = withoutChildren(node);
    if (parent !== undefined) flat.parent = parent;
    levels[level]!.nodes.push(flat);
    for (const c of node.children ?? []) visit(c, level + 1, node.path);
  };
  for (const root of Array.isArray(doc) ? doc : [doc]) visit(root, 0);
  return levels;
}

/** The structure of a tree: paths and types without fields. */
export function structureOf(doc: ViewDocument): StructureNode | StructureNode[] {
  const visit = (n: ViewNode): StructureNode => {
    const s: StructureNode = { path: n.path, type: n.type };
    if (n.children) s.children = n.children.map(visit);
    return s;
  };
  return Array.isArray(doc) ? doc.map(visit) : visit(doc);
}

/**
 * A field-group fragment: the group's fields of every node ("body" names
 * index.md), and the relations it names (their embedded targets or paths).
 */
export function fieldsFragment(doc: ViewDocument, group: string, names: string[]): FieldsFragment {
  const fields: FieldsFragment['fields'] = {};
  const relations: NonNullable<FieldsFragment['relations']> = {};
  const visit = (n: ViewNode) => {
    const out: Record<string, unknown> = {};
    const rel: Record<string, unknown> = {};
    for (const name of names) {
      if (name === 'body') {
        if (n.body !== undefined) out.body = n.body;
      } else if (name in n.fields) {
        out[name] = n.fields[name];
      } else if (n.relations && name in n.relations) {
        rel[name] = n.relations[name];
      }
    }
    fields[n.path] = out;
    if (Object.keys(rel).length) relations[n.path] = rel;
    for (const c of n.children ?? []) visit(c);
  };
  for (const root of Array.isArray(doc) ? doc : [doc]) visit(root);
  return Object.keys(relations).length ? { group, fields, relations } : { group, fields };
}

export { withoutChildren };
