/**
 * Views as fragments of the graph: a start (an entry or a type), steps that
 * follow a relation type, its inverse or the containment, and rules that say
 * which entries each step keeps. One walk gives the document the CLI
 * publishes and the counts the Studio shows beside each step.
 */
import { containmentOf, isA, relationStartsAt, targetTypesOf } from './types.js';
import type { ContentGraph, Edge, FieldValue, Metamodel, RelationType, Rule, ViewDefinition, ViewNode, ViewStep } from './types.js';

/** Whether a view is written as steps ("follow"), not as a flat list of relations. */
export const isStepView = (view: ViewDefinition): boolean => view.follow !== undefined;

/** What a name a step or a rule gives stands for in the metamodel. */
export type Followed = { kind: 'children' } | { kind: 'forward' | 'inverse'; relation: RelationType };

/** "children" (or the containment's name), a relation type's name or an inverse name; null: none of them. */
export function followed(metamodel: Metamodel, name: string): Followed | null {
  if (name === 'children' || name === containmentOf(metamodel)?.name) return { kind: 'children' };
  const forward = metamodel.relations?.[name];
  if (forward) return { kind: 'forward', relation: forward };
  const inverse = Object.values(metamodel.relations ?? {}).find((r) => r.inverse === name && r.kind !== 'containment');
  return inverse ? { kind: 'inverse', relation: inverse } : null;
}

/** The edges of the graph both ways. The index of what points at an entry is made once, when first asked for. */
export interface Links {
  /** Where `name` leads from an entry, in order; a missing target is kept. */
  from(path: string, name: string): Edge[];
  /** Whether an entry passes a rule. */
  passes(path: string, rule: Rule): boolean;
}

export function linksOf(graph: ContentGraph, metamodel: Metamodel): Links {
  let incoming: Map<string, Map<string, Edge[]>> | null = null;
  const pointing = (path: string, relation: string): Edge[] => {
    if (!incoming) {
      incoming = new Map();
      for (const e of [...graph.values()].sort((a, b) => a.path.localeCompare(b.path))) {
        for (const [name, edges] of Object.entries(e.relations ?? {})) {
          const byTarget = incoming.get(name) ?? new Map<string, Edge[]>();
          incoming.set(name, byTarget);
          for (const edge of edges) {
            const list = byTarget.get(edge.to) ?? [];
            list.push(edge.props ? { to: e.path, props: edge.props } : { to: e.path });
            byTarget.set(edge.to, list);
          }
        }
      }
    }
    return incoming.get(relation)?.get(path) ?? [];
  };
  const names = new Map<string, Followed | null>();
  const from = (path: string, name: string): Edge[] => {
    if (!names.has(name)) names.set(name, followed(metamodel, name));
    const f = names.get(name);
    const entry = graph.get(path);
    if (!f || !entry) return [];
    if (f.kind === 'children') return entry.children.map((to) => ({ to }));
    return f.kind === 'forward' ? (entry.relations?.[f.relation.name] ?? []) : pointing(path, f.relation.name);
  };
  const passes = (path: string, rule: Rule): boolean => {
    const entry = graph.get(path);
    if (!entry) return false;
    let ok: boolean;
    if (rule.type !== undefined) ok = isA(metamodel, entry.type, rule.type);
    else {
      const values: FieldValue[] =
        rule.relation !== undefined
          ? from(path, rule.relation).map((e) => e.to)
          : [rule.field === 'body' ? entry.body : entry.fields[rule.field ?? '']].flat().filter((v): v is FieldValue => v !== undefined && v !== null && v !== '');
      if (rule.is !== undefined) ok = values.some((v) => v === rule.is);
      else if (rule.contains !== undefined) {
        const q = rule.contains.toLowerCase();
        ok = values.some((v) => String(v).toLowerCase().includes(q));
      } else ok = values.length > 0;
    }
    return rule.not ? !ok : ok;
  };
  return { from, passes };
}

/** The entries a view starts at, before its rules: one entry, or every entry of a type, by path. */
export function startOf(view: ViewDefinition, graph: ContentGraph, metamodel: Metamodel): string[] {
  if ('entry' in view.root) return graph.has(view.root.entry) ? [view.root.entry] : [];
  const { type } = view.root;
  return [...graph.values()]
    .filter((e) => isA(metamodel, e.type, type))
    .map((e) => e.path)
    .sort((a, b) => a.localeCompare(b));
}

/** What one step of a view comes to: what it reaches, and what its rules keep of that. */
export interface StepWalk {
  reached: string[];
  kept: string[];
  follow: StepWalk[];
}

export interface ViewWalk {
  start: StepWalk;
  /** Every entry of the view. */
  entries: Set<string>;
}

/** Walks a view's steps over the graph. Each entry is counted once per step, however many ways lead to it. */
export function walkView(view: Pick<ViewDefinition, 'root' | 'where' | 'follow'>, graph: ContentGraph, metamodel: Metamodel, links: Links = linksOf(graph, metamodel)): ViewWalk {
  const entries = new Set<string>();
  const keep = (reached: string[], rules: Rule[] | undefined) => reached.filter((p) => (rules ?? []).every((r) => links.passes(p, r)));
  const walk = (step: ViewStep, from: string[]): StepWalk => {
    const seen = new Set<string>();
    const queue = [...from];
    for (let i = 0; i < queue.length; i++) {
      for (const { to } of links.from(queue[i]!, step.relation)) {
        if (seen.has(to) || !graph.has(to)) continue;
        seen.add(to);
        if (step.deep) queue.push(to);
      }
    }
    return next([...seen], step);
  };
  const next = (reached: string[], at: { where?: Rule[]; follow?: ViewStep[] }): StepWalk => {
    const kept = keep(reached, at.where);
    for (const p of kept) entries.add(p);
    return { reached, kept, follow: (at.follow ?? []).map((s) => walk(s, kept)) };
  };
  return { start: next(startOf(view as ViewDefinition, graph, metamodel), view), entries };
}

/** The steps of a variant: those of the relations it names, down to its depth. */
export function variantSteps(steps: ViewStep[], relations: string[] | undefined, depth: number | undefined): ViewStep[] {
  if (depth === 0) return [];
  return steps
    .filter((s) => !relations || relations.includes(s.relation))
    .map((s) => ({ ...s, follow: variantSteps(s.follow ?? [], relations, depth === undefined ? undefined : depth - 1) }));
}

/** The documents of a view's start, each with what its steps reach embedded, and every entry read on the way. */
export function resolveSteps(
  view: Pick<ViewDefinition, 'name' | 'root' | 'where'> & { fields?: string[]; follow: ViewStep[] },
  graph: ContentGraph,
  metamodel: Metamodel,
): { nodes: ViewNode[]; deps: Set<string> } {
  const links = linksOf(graph, metamodel);
  const deps = new Set<string>();
  const forward = Object.values(metamodel.relations ?? {}).filter((r) => r.kind !== 'containment');
  const keeps = (path: string, rules: Rule[] | undefined) => {
    deps.add(path);
    for (const r of rules ?? []) {
      // What points at an entry decides here: a change of it changes the view.
      if (r.relation !== undefined && followed(metamodel, r.relation)?.kind === 'inverse') for (const e of links.from(path, r.relation)) deps.add(e.to);
    }
    return (rules ?? []).every((r) => links.passes(path, r));
  };

  const build = (path: string, fields: string[] | undefined, steps: ViewStep[], deep: ViewStep | null, chain: string[], props?: Record<string, FieldValue>): ViewNode => {
    const entry = graph.get(path)!;
    const wanted = (name: string) => !fields || fields.includes(name);
    const node: ViewNode = { path, type: entry.type, fields: Object.fromEntries(Object.entries(entry.fields).filter(([name]) => wanted(name))) };
    if (entry.body && wanted('body')) node.body = entry.body;
    const relations: Record<string, unknown> = {};
    const all = deep ? [deep, ...steps] : steps;
    for (const r of forward) {
      const edges = entry.relations?.[r.name];
      // A relation not followed gives the paths it points at, like a field.
      if (edges?.length && wanted(r.name) && !all.some((s) => s.relation === r.name)) relations[r.name] = r.many ? edges.map((e) => e.to) : edges[0]!.to;
    }
    for (const step of all) {
      const found = collect(path, step, step === deep ? chain : [path]);
      if (!found.length) continue;
      const f = followed(metamodel, step.relation)!;
      if (f.kind === 'children') node.children = found as ViewNode[];
      else relations[step.relation] = f.kind === 'forward' && !f.relation.many ? found[0] : found;
    }
    if (Object.keys(relations).length) node.relations = relations;
    if (props) node.edge = props;
    return node;
  };

  /** What a step reaches from one entry; a left-out entry of a deep step gives its place to what it holds. */
  const collect = (path: string, step: ViewStep, chain: string[]): (ViewNode | { $ref: string; missing?: true })[] => {
    const out: (ViewNode | { $ref: string; missing?: true })[] = [];
    for (const edge of links.from(path, step.relation)) {
      if (!graph.has(edge.to)) {
        if (!step.where?.length) out.push({ $ref: edge.to, missing: true });
        continue;
      }
      if (step.deep && chain.includes(edge.to)) {
        out.push({ $ref: edge.to });
        continue;
      }
      const next = [...chain, edge.to];
      if (keeps(edge.to, step.where)) out.push(build(edge.to, step.fields, step.follow ?? [], step.deep ? step : null, next, edge.props));
      else if (step.deep) out.push(...collect(edge.to, step, next));
    }
    return out;
  };

  const start = startOf(view as ViewDefinition, graph, metamodel);
  return { nodes: start.filter((p) => keeps(p, view.where)).map((p) => build(p, view.fields, view.follow, null, [p])), deps };
}

/**
 * The steps that say what a view in the older format does: its relations
 * from the types they start at, followed as many times as "referenceDepth",
 * each once on a way. The older format cuts a way at its depth and leaves
 * paths there, so the documents can differ in how far they go.
 */
export function stepsOfView(view: ViewDefinition, metamodel: Metamodel): ViewStep[] {
  if (view.follow) return view.follow;
  const all = Object.keys(metamodel.types);
  const containment = containmentOf(metamodel)?.name ?? 'children';
  const names = (view.relations ?? []).filter((n) => followed(metamodel, n)?.kind !== 'children' && followed(metamodel, n));
  const embedded = (name: string) => (typeof view.referenceChildren === 'object' ? (view.referenceChildren[name] ?? 0) : (view.referenceChildren ?? 0));
  const targets = (name: string, types: string[]): string[] => {
    const f = followed(metamodel, name)!;
    if (f.kind === 'children') {
      const c = containmentOf(metamodel);
      return c ? uniq(types.flatMap((t) => (relationStartsAt(metamodel, c, t) ? (targetTypesOf(metamodel, c, t) ?? all) : []))) : all;
    }
    if (f.kind === 'forward') return uniq(types.flatMap((t) => (relationStartsAt(metamodel, f.relation, t) ? (targetTypesOf(metamodel, f.relation, t) ?? all) : [])));
    return all.filter((t) => relationStartsAt(metamodel, f.relation, t) && (targetTypesOf(metamodel, f.relation, t) ?? all).some((x) => types.includes(x)));
  };
  const steps = (types: string[], left: number, used: string[]): ViewStep[] =>
    left < 1
      ? []
      : names.flatMap((name): ViewStep[] => {
          if (used.includes(name)) return [];
          let to = targets(name, types);
          if (!to.length) return [];
          const deep = left > 1 && targets(name, to).length > 0;
          if (deep) for (let more = targets(name, to); more.some((t) => !to.includes(t)); more = targets(name, to)) to = uniq([...to, ...more]);
          const held = embedded(name);
          const follow = [...(held ? [{ relation: containment, ...(held > 1 ? { deep: true as const } : {}) }] : []), ...steps(to, left - 1, [...used, name])];
          return [{ relation: name, ...(deep ? { deep: true as const } : {}), ...(follow.length ? { follow } : {}) }];
        });
  const start = 'type' in view.root ? all.filter((t) => isA(metamodel, t, (view.root as { type: string }).type)) : all;
  const children = (view.relations ?? []).some((n) => followed(metamodel, n)?.kind === 'children') && (view.depth ?? 0) > 0;
  const below = children ? uniq([...targets(containment, start)]) : [];
  return [
    ...steps(start, view.referenceDepth ?? 1, []),
    ...(children
      ? [{ relation: containment, ...((view.depth ?? 0) > 1 ? { deep: true as const } : {}), ...(view.fields ? { fields: view.fields } : {}), ...((f) => (f.length ? { follow: f } : {}))(steps((view.depth ?? 0) > 1 ? all : below, view.referenceDepth ?? 1, [])) }]
      : []),
  ];
}

const uniq = (list: string[]) => [...new Set(list)];
