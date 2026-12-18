/**
 * Migration Planner: compares two metamodel versions, finds the content
 * entries a breaking change affects, proposes a migration (rename, default
 * value or removal of a field or a relation) and applies the one the editor
 * picks. It also converts the format before relation types (reference
 * fields, children lists) into relation types and edges.
 */
import { effectiveGraph } from './based.js';
import type { FileSystem } from './fs.js';
import { writeContentType, writeEntry, writeRelationType, writeView, type Repository } from './repository.js';
import { fieldsOf } from './types.js';
import type {
  FoligraphConfig,
  ContentEntry,
  ContentGraph,
  ContentType,
  Edge,
  FieldValue,
  Metamodel,
  RelationPair,
  RelationType,
  ViewDefinition,
} from './types.js';

export type MetamodelChange =
  | { kind: 'field-removed'; type: string; field: string }
  | { kind: 'field-required'; type: string; field: string }
  | { kind: 'field-type-changed'; type: string; field: string; from: string; to: string }
  | { kind: 'type-removed'; type: string }
  | { kind: 'relation-removed'; relation: string };

export type MigrationOp =
  | { kind: 'rename'; type: string; from: string; to: string }
  | { kind: 'default'; type: string; field: string; value: FieldValue }
  | { kind: 'remove'; type: string; field: string }
  | { kind: 'rename-relation'; from: string; to: string }
  | { kind: 'remove-relation'; relation: string };

export interface MigrationProposal {
  change: MetamodelChange;
  /** Paths of the affected content entries. */
  affected: string[];
  /** The migrations the editor may pick from, the most likely first. */
  options: MigrationOp[];
}

/** The breaking differences between two metamodel versions. */
export function diffMetamodel(before: Metamodel, after: Metamodel): MetamodelChange[] {
  const changes: MetamodelChange[] = [];
  for (const [name, oldType] of Object.entries(before.types)) {
    const newType = after.types[name];
    if (!newType) {
      changes.push({ kind: 'type-removed', type: name });
      continue;
    }
    const oldFields = fieldsOf(before, name);
    const newFields = fieldsOf(after, name);
    for (const of of oldFields) {
      const nf = newFields.find((f) => f.name === of.name);
      if (!nf) changes.push({ kind: 'field-removed', type: name, field: of.name });
      else if (nf.type !== of.type || !!nf.many !== !!of.many) {
        changes.push({
          kind: 'field-type-changed',
          type: name,
          field: of.name,
          from: of.type + (of.many ? '[]' : ''),
          to: nf.type + (nf.many ? '[]' : ''),
        });
      }
    }
    for (const nf of newFields) {
      const of = oldFields.find((f) => f.name === nf.name);
      if (nf.required && (!of || !of.required)) changes.push({ kind: 'field-required', type: name, field: nf.name });
    }
  }
  for (const [name, r] of Object.entries(before.relations ?? {})) {
    if (r.kind !== 'containment' && !after.relations?.[name]) changes.push({ kind: 'relation-removed', relation: name });
  }
  return changes;
}

/** Whether an entry's file says something by a relation: its edges, or what it does with those of its base. */
const says = (e: ContentEntry, relation: string) => !!(e.relations?.[relation]?.length || e.overrides?.[relation] || e.locked?.relations?.[relation]);

function entriesOf(graph: ContentGraph, type: string): ContentEntry[] {
  return [...graph.values()].filter((e) => e.type === type).sort((a, b) => a.path.localeCompare(b.path));
}

/** Proposes a migration for each breaking change that affects existing entries. */
export function proposeMigrations(before: Metamodel, after: Metamodel, graph: ContentGraph): MigrationProposal[] {
  const proposals: MigrationProposal[] = [];
  /** With what comes from their bases: that is not missing. */
  const whole = effectiveGraph(graph, before);
  for (const change of diffMetamodel(before, after)) {
    if (change.kind === 'relation-removed') {
      const affected = [...graph.values()].filter((e) => says(e, change.relation)).map((e) => e.path).sort();
      if (!affected.length) continue;
      // A relation added with the same kind of target list looks like a rename.
      const old = before.relations[change.relation]!;
      const renames = Object.values(after.relations ?? {})
        .filter((r) => !before.relations?.[r.name] && r.kind !== 'containment' && !!r.many === !!old.many)
        .map((r): MigrationOp => ({ kind: 'rename-relation', from: change.relation, to: r.name }));
      proposals.push({ change, affected, options: [...renames, { kind: 'remove-relation', relation: change.relation }] });
      continue;
    }
    if (change.kind === 'type-removed') {
      const affected = entriesOf(graph, change.type).map((e) => e.path);
      if (affected.length) proposals.push({ change, affected, options: [] });
      continue;
    }
    const entries = entriesOf(graph, change.type);
    if (change.kind === 'field-removed') {
      const affected = entries.filter((e) => e.fields[change.field] !== undefined).map((e) => e.path);
      if (!affected.length) continue;
      const oldField = fieldsOf(before, change.type).find((f) => f.name === change.field)!;
      const beforeNames = new Set(fieldsOf(before, change.type).map((f) => f.name));
      // A field added with the same data type looks like a rename.
      const renames = fieldsOf(after, change.type)
        .filter((f) => !beforeNames.has(f.name) && f.type === oldField.type && !!f.many === !!oldField.many)
        .map((f): MigrationOp => ({ kind: 'rename', type: change.type, from: change.field, to: f.name }));
      proposals.push({
        change,
        affected,
        options: [...renames, { kind: 'remove', type: change.type, field: change.field }],
      });
    } else if (change.kind === 'field-required') {
      const lacks = (e: ContentEntry) => e.fields[change.field] === undefined || e.fields[change.field] === null;
      const affected = entries.filter((e) => !e.abstract && lacks(whole.get(e.path)!)).map((e) => e.path);
      if (!affected.length) continue;
      const field = fieldsOf(after, change.type).find((f) => f.name === change.field)!;
      proposals.push({ change, affected, options: [{ kind: 'default', type: change.type, field: change.field, value: defaultFor(field.type, field.options) }] });
    } else {
      const affected = entries.filter((e) => e.fields[change.field] !== undefined).map((e) => e.path);
      if (!affected.length) continue;
      const field = fieldsOf(after, change.type).find((f) => f.name === change.field)!;
      proposals.push({
        change,
        affected,
        options: [
          { kind: 'default', type: change.type, field: change.field, value: defaultFor(field.type, field.options) },
          { kind: 'remove', type: change.type, field: change.field },
        ],
      });
    }
  }
  return proposals;
}

function defaultFor(type: string, options?: string[]): FieldValue {
  switch (type) {
    case 'number':
      return 0;
    case 'boolean':
      return false;
    case 'select':
      return options?.[0] ?? '';
    case 'date':
      return new Date().toISOString().slice(0, 10);
    case 'datetime':
      return new Date().toISOString();
    default:
      return '';
  }
}

/** Applies a migration to the entries of the graph it concerns; returns the changed entries. */
export function applyMigration(op: MigrationOp, graph: ContentGraph, only?: string[]): ContentEntry[] {
  const changed: ContentEntry[] = [];
  if (op.kind === 'rename-relation' || op.kind === 'remove-relation') {
    const name = op.kind === 'rename-relation' ? op.from : op.relation;
    for (const entry of [...graph.values()].sort((a, b) => a.path.localeCompare(b.path))) {
      if (only && !only.includes(entry.path)) continue;
      if (!says(entry, name)) continue;
      const edges = entry.relations?.[name] ?? [];
      const relations = { ...entry.relations };
      delete relations[name];
      if (op.kind === 'rename-relation' && edges.length) relations[op.to] = [...(relations[op.to] ?? []), ...edges];
      const renamed = <T>(x: Record<string, T> | undefined) =>
        x && Object.fromEntries(Object.entries(x).flatMap(([r, v]) => (r !== name ? [[r, v]] : op.kind === 'rename-relation' ? [[op.to, v]] : [])));
      const next = { ...entry, relations, overrides: renamed(entry.overrides), locked: entry.locked && { ...entry.locked, relations: renamed(entry.locked.relations) } };
      graph.set(entry.path, next);
      changed.push(next);
    }
    return changed;
  }
  for (const entry of entriesOf(graph, op.type)) {
    if (only && !only.includes(entry.path)) continue;
    const fields = { ...entry.fields };
    if (op.kind === 'rename') {
      if (fields[op.from] === undefined) continue;
      fields[op.to] = fields[op.from]!;
      delete fields[op.from];
    } else if (op.kind === 'remove') {
      if (fields[op.field] === undefined) continue;
      delete fields[op.field];
    } else {
      fields[op.field] = op.value;
    }
    const gone = op.kind === 'rename' ? op.from : op.kind === 'remove' ? op.field : null;
    const locks = entry.locked?.fields?.flatMap((f) => (f !== gone ? [f] : op.kind === 'rename' ? [op.to] : []));
    const next = { ...entry, fields, ...(locks ? { locked: { ...entry.locked, fields: locks } } : {}) };
    graph.set(entry.path, next);
    changed.push(next);
  }
  return changed;
}

/** Applies a migration and writes the changed entries' meta.json; returns the written files. */
export async function writeMigration(
  fs: FileSystem,
  config: FoligraphConfig,
  op: MigrationOp,
  graph: ContentGraph,
  only?: string[],
): Promise<string[]> {
  const files: string[] = [];
  for (const entry of applyMigration(op, graph, only)) {
    files.push(...(await writeEntry(fs, config, entry)));
  }
  return files;
}

// ---------- the format before relation types ----------

export interface RelationMigrationPlan {
  /** The relation types to write: one per reference field name, and the containment. */
  relations: RelationType[];
  /** The content types without their reference fields and children lists. */
  types: ContentType[];
  /** The entries whose reference field values became edges. */
  entries: ContentEntry[];
  /** The views that followed "children", now following the containment by its name. */
  views: ViewDefinition[];
}

/** Pairs with the same targets merged into one (their sources joined), in the order they first appear. */
function mergePairs(pairs: RelationPair[]): RelationPair[] {
  const out: RelationPair[] = [];
  for (const p of pairs) {
    const same = out.find((o) => o.to.join('\u0000') === p.to.join('\u0000'));
    if (same) for (const f of p.from) (same.from.includes(f) ? null : same.from.push(f));
    else out.push({ from: [...p.from], to: [...p.to] });
  }
  return out;
}

/**
 * Plans the conversion of the old format into relation types: each reference
 * field name becomes a relation type (its pairs from the fields' "to" lists,
 * many if any of them is a list, required if all of them are), the children
 * lists become the containment relation type "contains" ("children" when a
 * reference field is called "contains"), the reference values become edges
 * in meta.json, and views follow the containment by its name. Changes
 * nothing; returns nothing to do for a metamodel already converted.
 */
export function planRelationMigration(metamodel: Metamodel, graph: ContentGraph, views: Record<string, ViewDefinition>): RelationMigrationPlan {
  const types = Object.values(metamodel.types);
  const byName = new Map<string, { type: string; field: ContentType['fields'][number] }[]>();
  for (const t of types) {
    for (const f of t.fields ?? []) if (f.type === 'reference') byName.set(f.name, [...(byName.get(f.name) ?? []), { type: t.name, field: f }]);
  }
  const hasChildren = types.some((t) => t.children !== undefined);
  const plan: RelationMigrationPlan = { relations: [], types: [], entries: [], views: [] };
  if (!byName.size && !hasChildren) return plan;

  for (const [name, uses] of [...byName].sort(([a], [b]) => a.localeCompare(b))) {
    const first = uses[0]!.field;
    const r: RelationType = { name, allow: mergePairs(uses.map((u) => ({ from: [u.type], to: u.field.to?.length ? u.field.to : ['*'] }))) };
    if (first.label) r.label = first.label;
    if (first.description) r.description = first.description;
    if (uses.some((u) => u.field.many)) r.many = true;
    if (uses.every((u) => u.field.required)) r.required = true;
    if (!metamodel.relations?.[name]) plan.relations.push(r);
  }

  let containment = Object.values(metamodel.relations ?? {}).find((r) => r.kind === 'containment')?.name;
  if (!containment && hasChildren) {
    const name = byName.has('contains') || metamodel.relations?.contains ? 'children' : 'contains';
    const allAny = types.every((t) => t.children === undefined);
    const pairs = allAny
      ? [{ from: ['*'], to: ['*'] }]
      : mergePairs(types.filter((t) => t.children === undefined || t.children.length).map((t) => ({ from: [t.name], to: t.children ?? ['*'] })));
    plan.relations.push({ name, label: 'Contains', description: 'The folder tree: an entry holds its child entries as subfolders.', kind: 'containment', many: true, allow: pairs });
    containment = name;
  }

  for (const t of types) {
    if (!t.children && !(t.fields ?? []).some((f) => f.type === 'reference')) continue;
    const { children: _children, ...rest } = t;
    plan.types.push({ ...rest, fields: (t.fields ?? []).filter((f) => f.type !== 'reference') });
  }

  for (const e of [...graph.values()].sort((a, b) => a.path.localeCompare(b.path))) {
    const type = metamodel.types[e.type];
    const refs = (type?.fields ?? []).filter((f) => f.type === 'reference' && e.fields[f.name] !== undefined);
    if (!refs.length) continue;
    const fields = { ...e.fields };
    const relations: Record<string, Edge[]> = { ...e.relations };
    for (const f of refs) {
      const v = fields[f.name];
      delete fields[f.name];
      const targets = (Array.isArray(v) ? v : [v]).filter((x): x is string => typeof x === 'string' && x.length > 0);
      const edges = [...(relations[f.name] ?? [])];
      for (const to of targets) if (!edges.some((x) => x.to === to)) edges.push({ to });
      if (edges.length) relations[f.name] = edges;
    }
    plan.entries.push({ ...e, fields, relations });
  }

  if (containment && containment !== 'children') {
    const swap = (list?: string[]) => list?.map((r) => (r === 'children' ? containment! : r));
    for (const v of Object.values(views).sort((a, b) => a.name.localeCompare(b.name))) {
      const uses = v.relations?.includes('children') || Object.values(v.variants ?? {}).some((x) => x.relations?.includes('children'));
      if (!uses) continue;
      const next: ViewDefinition = { ...v, relations: swap(v.relations)! };
      if (v.variants) next.variants = Object.fromEntries(Object.entries(v.variants).map(([k, x]) => [k, x.relations ? { ...x, relations: swap(x.relations) } : x]));
      plan.views.push(next);
    }
  }
  return plan;
}

/** True if the plan converts anything. */
export function relationMigrationNeeded(plan: RelationMigrationPlan): boolean {
  return plan.relations.length + plan.types.length + plan.entries.length + plan.views.length > 0;
}

/** Writes a relation migration plan: the relation types, the content types, the entries' meta.json and the views. Returns the written files. */
export async function writeRelationMigration(fs: FileSystem, config: FoligraphConfig, plan: RelationMigrationPlan): Promise<string[]> {
  const files: string[] = [];
  for (const r of plan.relations) files.push(await writeRelationType(fs, config, r));
  for (const t of plan.types) files.push(await writeContentType(fs, config, t));
  for (const e of plan.entries) files.push(...(await writeEntry(fs, config, { path: e.path, type: e.type, fields: e.fields, body: e.body, order: e.order, relations: e.relations })));
  for (const v of plan.views) files.push(await writeView(fs, config, v));
  return files;
}

/** Plans and writes the relation migration of a working copy; returns the plan and the written files. */
export async function migrateRelations(fs: FileSystem, repo: Repository): Promise<{ plan: RelationMigrationPlan; files: string[] }> {
  const plan = planRelationMigration(repo.metamodel, repo.graph, repo.views);
  return { plan, files: relationMigrationNeeded(plan) ? await writeRelationMigration(fs, repo.config, plan) : [] };
}
