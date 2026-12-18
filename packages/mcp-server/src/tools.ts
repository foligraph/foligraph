/**
 * The MCP server's tools: the Studio's operations on content, the
 * metamodel, view definitions and changes, on the files of the local
 * working copy. Each write validates what it wrote and returns the findings
 * for it — the same findings the Studio shows and the Check Run reports.
 */
import { promises as fsp } from 'node:fs';
import { basename, isAbsolute, resolve } from 'node:path';
import {
  ARRANGES,
  basedOnIt,
  containmentOf,
  createEntry,
  deleteContentType,
  deleteEntry,
  deleteRelationType,
  deleteView,
  diffMetamodel,
  effectiveGraph,
  entryDir,
  FIELD_ROLES,
  FIELD_TYPES,
  fieldsOf,
  fieldWithRole,
  INDEX_FILE,
  isA,
  joinPath,
  makeOwn,
  META_FILE,
  migrateRelations,
  moveEntry,
  pathsAfter,
  reorderChildren,
  planRelationMigration,
  proposeMigrations,
  readRepository,
  relationsDirOf,
  resolveView,
  setEdges,
  standsIn,
  validateEntryPath,
  validateRepository,
  variantNames,
  variantOptions,
  writeContentType,
  writeEntry,
  writeMigration,
  writeRelationType,
  writeView,
  type Based,
  type FoligraphConfig,
  type ContentGraph,
  type ContentType,
  type Edge,
  type FieldValue,
  type Finding,
  type Metamodel,
  type MigrationOp,
  type RelationType,
  type Repository,
  type ViewDefinition,
} from '@foligraph/core';
import { HelperError, Workspace, type WorkspaceOptions } from '@foligraph/studio-helper';
import { z } from 'zod';

// ---------- context ----------

export interface ToolContext {
  root: string;
  workspace(): Promise<Workspace>;
}

export function createContext(options: WorkspaceOptions): ToolContext {
  let ws: Promise<Workspace> | undefined;
  return {
    root: resolve(options.root),
    workspace: () => {
      ws ??= Workspace.open(options).catch((e: unknown) => {
        ws = undefined;
        throw e;
      });
      return ws;
    },
  };
}

// ---------- helpers ----------

const NAME = /^[A-Za-z][A-Za-z0-9_-]*$/;

function checkName(kind: string, name: string): void {
  if (!NAME.test(name)) throw new HelperError(`Invalid ${kind} name "${name}": letters, digits, "_" and "-", starting with a letter`, { code: 'invalid-name' });
}

async function load(ctx: ToolContext): Promise<{ ws: Workspace; repo: Repository; findings: Finding[] }> {
  const ws = await ctx.workspace();
  const repo = await readRepository(ws.fs);
  return { ws, repo, findings: validateRepository(repo) };
}

/** The same, where the entry that is to be changed has a file: one that its parent only has from its base gets it. */
async function loadOwn(ctx: ToolContext, path: string) {
  const before = await load(ctx);
  const made = await makeOwn(before.ws.fs, before.repo.config, effectiveGraph(before.repo.graph, before.repo.metamodel), path);
  return made.length ? load(ctx) : before;
}

const key = (f: Finding) => JSON.stringify([f.code, f.entry, f.field, f.relation, f.file, f.view, f.pointer, f.message]);

/** Findings in `after` that were not in `before`. */
function newFindings(before: Finding[], after: Finding[]): Finding[] {
  const seen = new Set(before.map(key));
  return after.filter((f) => !seen.has(key(f)));
}

function entryFindings(findings: Finding[], repo: Repository, path: string): Finding[] {
  const dir = entryDir(repo.config, path);
  return findings.filter(
    (f) => f.entry === path || f.file === joinPath(dir, META_FILE) || f.file === joinPath(dir, INDEX_FILE),
  );
}

function typeFindings(findings: Finding[], repo: Repository, name: string): Finding[] {
  const file = joinPath(repo.config.typesDir, `${name}.json`);
  // Its entries, and those of the types that extend it: they have its fields.
  const entriesOfType = new Set([...repo.graph.values()].filter((e) => isA(repo.metamodel, e.type, name)).map((e) => e.path));
  return findings.filter(
    (f) =>
      f.file === file ||
      (f.code.startsWith('metamodel.') && f.message.includes(`Content type "${name}"`)) ||
      (f.entry !== undefined && entriesOfType.has(f.entry)),
  );
}

function relationFindings(findings: Finding[], repo: Repository, name: string): Finding[] {
  const file = joinPath(relationsDirOf(repo.config), `${name}.json`);
  return findings.filter((f) => f.relation === name || f.file === file);
}

function viewFindings(findings: Finding[], repo: Repository, name: string): Finding[] {
  const file = joinPath(repo.config.viewsDir, `${name}.json`);
  return findings.filter((f) => f.view === name || f.file === file);
}

function summarize(findings: Finding[]) {
  return {
    ok: !findings.some((f) => f.severity === 'error'),
    errors: findings.filter((f) => f.severity === 'error').length,
    warnings: findings.filter((f) => f.severity === 'warning').length,
    findings,
  };
}

/** An entry's title: the value of the field its type gives the role "title". */
function label(mm: Metamodel, type: string, fields: Record<string, FieldValue>): string | undefined {
  const f = fieldWithRole(mm, type, 'title');
  const v = f ? fields[f.name] : undefined;
  return typeof v === 'string' ? v : undefined;
}

interface TreeNode {
  path: string;
  name: string;
  type: string;
  label?: string;
  children?: TreeNode[];
}

function tree(mm: Metamodel, graph: ContentGraph, paths: string[], depth: number): TreeNode[] {
  return paths
    .filter((p) => graph.has(p))
    .map((p) => {
      const e = graph.get(p)!;
      const node: TreeNode = { path: p, name: p.slice(p.lastIndexOf('/') + 1), type: e.type };
      const l = label(mm, e.type, e.fields);
      if (l !== undefined) node.label = l;
      if (e.children.length) node.children = depth > 1 ? tree(mm, graph, e.children, depth - 1) : [];
      return node;
    });
}

/** The JSON files directly in a folder at a git revision (read with git show), parsed; unparsable ones left out. */
async function jsonFilesAt(ws: Workspace, rev: string, dir: string): Promise<unknown[]> {
  const out: unknown[] = [];
  for (const file of await ws.git.listFiles(rev, dir)) {
    if (!file.endsWith('.json') || file.slice(dir.length + 1).includes('/')) continue;
    const text = await ws.git.showFile(rev, file);
    if (text === null) continue;
    try {
      out.push(JSON.parse(text));
    } catch {
      // unparsable then: nothing to compare
    }
  }
  return out;
}

/** The metamodel (content types and relation types) at a git revision. */
async function metamodelAt(ws: Workspace, rev: string, config: FoligraphConfig): Promise<Metamodel> {
  if (!/^[A-Za-z0-9._/~^-]+$/.test(rev) || rev.startsWith('-')) throw new HelperError(`Invalid revision "${rev}"`, { code: 'invalid-request' });
  const types: Record<string, ContentType> = {};
  for (const t of (await jsonFilesAt(ws, rev, config.typesDir)) as ContentType[]) {
    if (t && typeof t.name === 'string' && Array.isArray(t.fields)) types[t.name] = t;
  }
  const relations: Record<string, RelationType> = {};
  for (const r of (await jsonFilesAt(ws, rev, relationsDirOf(config))) as RelationType[]) {
    if (r && typeof r.name === 'string' && Array.isArray(r.allow)) relations[r.name] = r;
  }
  return { types, relations };
}

async function planMigration(ctx: ToolContext, against: string) {
  const { ws, repo } = await load(ctx);
  if (!(await ws.git.isRepository())) throw new HelperError('The folder is not a git working copy', { status: 409, code: 'no-git' });
  const before = await metamodelAt(ws, against, repo.config);
  return {
    against,
    changes: diffMetamodel(before, repo.metamodel),
    proposals: proposeMigrations(before, repo.metamodel, repo.graph),
  };
}

// ---------- schemas ----------

const fieldValue: z.ZodType<FieldValue> = z.lazy(() =>
  z.union([z.string(), z.number(), z.boolean(), z.null(), z.array(fieldValue), z.record(z.string(), fieldValue)]),
);
const fieldsSchema = z.record(z.string(), fieldValue);

const fieldDef = z
  .object({
    name: z.string(),
    type: z.enum(FIELD_TYPES as [string, ...string[]]),
    label: z.string().optional(),
    required: z.boolean().optional(),
    many: z.boolean().optional(),
    options: z.array(z.string()).optional(),
    maxLength: z.number().optional(),
    description: z.string().optional(),
    condition: z.boolean().optional().describe('Its value limits who sees the entry, or when (a device, a date)'),
    role: z
      .enum(FIELD_ROLES as [string, ...string[]])
      .optional()
      .describe('"title": the text that names the entry, "slug": the one it is addressed by; one of each in a type, with the types it extends'),
  })
  .passthrough();

const contentTypeSchema = z
  .object({
    name: z.string().describe('The type name, e.g. "Article"; stored as model/types/<name>.json'),
    label: z.string().optional(),
    description: z.string().optional(),
    extends: z.string().optional().describe('Its parent, e.g. "Widget": it takes over the parent\'s fields and relations, and is allowed wherever the parent is'),
    abstract: z.boolean().optional().describe('Only to be extended: no entry may have this type itself'),
    fields: z.array(fieldDef).describe('Its own value fields only, not those of its parent; links to other entries are relation types (write_relation_type)'),
    group: z.string().optional().describe('The group (family) of the type, e.g. "widget"; others allow the whole group with "@widget"'),
    arrange: z
      .enum(ARRANGES as [string, ...string[]])
      .optional()
      .describe('How its parts stand: "row" side by side, "column" (the default) under each other; taken over by the types that extend it. Not a look: the application decides that'),
    slot: z.boolean().optional().describe('Its entry marks the place in a layout where the parts of the page go'),
  })
  .passthrough();

const pairEnds = z.array(z.string()).min(1).describe('Content type names (each with the types that extend it), "@<group>" for every type of a group, or "*" for any type');

const relationTypeSchema = z
  .object({
    name: z.string().describe('The relation name, e.g. "author"; stored as model/relations/<name>.json; an entry keeps its edges under meta.json "relations".<name>'),
    label: z.string().optional().describe('How people read it from the source to the target, a verb: "Contains", "Written by"'),
    description: z.string().optional(),
    kind: z
      .enum(['containment', 'composition'])
      .optional()
      .describe('"containment": the folder tree (at most one, usually "contains"); its edges are the child folders. What it names is the own of its holder and goes with it; a type no other relation leads to may stand nowhere else. "composition": the targets are parts of the source, in order; a part may be shared, and none may be a part of itself'),
    into: z.string().optional().describe('Composition: the targets go into what this other relation of the same source names, at the place marked there by a type with "slot": the sections of a page into its "layout". An entry with targets whose place is missing is an error'),
    allow: z
      .array(
        z.object({
          from: pairEnds,
          to: pairEnds,
          many: z.boolean().optional().describe('Containment only: false lets an entry hold one child of these types at most'),
          required: z.boolean().optional().describe('Containment only: an entry has to hold a child of these types'),
        }),
      )
      .describe('The pairs of content types it may join (source → target)'),
    many: z.boolean().optional().describe('A source may point at more than one target, in order. Counts all the targets of the relation: types that are counted apart (one layout, many sections) need a relation each'),
    required: z.boolean().optional().describe('Every entry of a source type must have an edge of it'),
    inverse: z.string().optional().describe('Its name read from the target, e.g. "posts" for "author": views can follow it backwards'),
    inverseLabel: z.string().optional().describe('How people read it from the target to the source: "Part of", "Wrote"'),
    props: z.array(fieldDef).optional().describe('Properties an edge may carry, defined like fields'),
  })
  .passthrough();

const edgeInput = z.union([
  z.string().describe('The target entry\'s path'),
  z.object({ to: z.string(), props: z.record(z.string(), fieldValue).optional().describe('The edge\'s properties, as its relation type defines them') }),
]);
const edgesInput = z
  .record(z.string(), z.array(edgeInput))
  .describe('Edges by relation type name: the target paths (or {to, props}) in order; an empty list removes the relation\'s edges');

const toEdges = (list: z.infer<typeof edgeInput>[]): Edge[] =>
  list.map((e) => (typeof e === 'string' ? { to: e } : e.props && Object.keys(e.props).length ? { to: e.to, props: e.props } : { to: e.to }));

const viewRule = z
  .object({
    type: z.string().optional().describe('The entry is of this content type or one that extends it'),
    field: z.string().optional(),
    relation: z.string().optional().describe('A relation or inverse name; its values are the paths it leads to'),
    is: z.union([z.string(), z.number(), z.boolean()]).optional(),
    contains: z.string().optional(),
    not: z.boolean().optional(),
  })
  .describe('One of type, field, relation; with neither "is" nor "contains": there is any value');

interface StepInput {
  relation: string;
  deep?: true;
  where?: z.infer<typeof viewRule>[];
  fields?: string[];
  follow?: StepInput[];
}
const viewStep: z.ZodType<StepInput> = z.lazy(() =>
  z.object({
    relation: z.string().describe('A relation type name, an inverse name (backwards), or the containment ("contains", or "children")'),
    deep: z.literal(true).optional().describe('Follow it again from what it reaches, all the way'),
    where: z.array(viewRule).optional(),
    fields: z.array(z.string()).optional(),
    follow: z.array(viewStep).optional(),
  }),
);

const viewSchema = z
  .object({
    name: z.string(),
    title: z.string().optional(),
    description: z.string().optional(),
    root: z.union([z.object({ entry: z.string() }), z.object({ type: z.string() })]),
    where: z.array(viewRule).optional().describe('Rules on the entries it starts at'),
    follow: z.array(viewStep).optional().describe('The steps from there; [] = only the start'),
    relations: z.array(z.string()).optional().describe('Older format, instead of "follow". The relations to follow: relation type names, inverse names (backwards), and the containment ("contains", or "children") for child entries'),
    depth: z.number().int().min(0).optional(),
    referenceDepth: z.number().int().min(0).optional(),
    fields: z.array(z.string()).optional(),
    variants: z
      .record(z.string(), z.object({ fields: z.array(z.string()).optional(), depth: z.number().int().optional(), relations: z.array(z.string()).optional() }))
      .optional(),
    fragments: z.array(z.record(z.string(), z.unknown())).optional(),
  })
  .passthrough();

const migrationOp = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('rename'), type: z.string(), from: z.string(), to: z.string() }),
  z.object({ kind: z.literal('default'), type: z.string(), field: z.string(), value: fieldValue }),
  z.object({ kind: z.literal('remove'), type: z.string(), field: z.string() }),
  z.object({ kind: z.literal('rename-relation'), from: z.string(), to: z.string() }),
  z.object({ kind: z.literal('remove-relation'), relation: z.string() }),
]);

/** What an entry says of the entry it is based on, and of those based on it. */
const basedInput = {
  basedOn: z.string().nullable().optional().describe('The entry this one is based on (same type, or one its type extends): fields, text and edges not given here come from it, except its title and slug, and it holds what the base holds: such a child entry has no file ("echo") until update_entry changes it. null: none'),
  abstract: z.boolean().optional().describe('A prototype: a pattern for the entries based on it, which applications do not get'),
  overrides: z
    .record(z.string(), z.object({ hide: z.array(z.string()).optional(), replace: z.record(z.string(), z.string()).optional(), after: z.record(z.string(), z.string()).optional() }))
    .optional()
    .describe('By relation, what becomes of the targets of the base: hide: those left out here (under the name of the containment: child entries of the base); replace: target of the base → own edge in its place; after: own edge → the target of the base it stands after ("" = first). The own edges themselves are in "relations". Replaces all overrides'),
  locked: z
    .object({ fields: z.array(z.string()).optional(), relations: z.record(z.string(), z.array(z.string())).optional() })
    .optional()
    .describe('What the entries based on this one may not change: field names ("body" = the text), and targets by relation. Replaces all locks'),
};
/** Only what was given, so that the rest stays as it is. */
function basedOf(args: { basedOn?: string | null | undefined; abstract?: boolean | undefined; overrides?: unknown; locked?: unknown }): Based {
  return {
    ...(args.basedOn === undefined ? {} : { basedOn: args.basedOn ?? undefined }),
    ...(args.abstract === undefined ? {} : { abstract: args.abstract }),
    ...(args.overrides === undefined ? {} : { overrides: args.overrides as Based['overrides'] }),
    ...(args.locked === undefined ? {} : { locked: args.locked as Based['locked'] }),
  };
}

const changeName = z.string().describe('The change name, e.g. "spring-campaign" (branch change/<name>)');

// ---------- tools ----------

export interface ToolDefinition<S extends z.ZodRawShape = z.ZodRawShape> {
  description: string;
  input: S;
  handler: (ctx: ToolContext, args: z.infer<z.ZodObject<S>>) => Promise<unknown>;
}

function tool<S extends z.ZodRawShape>(
  description: string,
  input: S,
  handler: (ctx: ToolContext, args: z.infer<z.ZodObject<S>>) => Promise<unknown>,
): ToolDefinition<S> {
  return { description, input, handler };
}

export const toolDefinitions = {
  // ----- session -----
  get_session: tool('The working copy: checked-out branch, main branch, git hosting, whether a hosting token and asset credentials were found, uncommitted edits.', {}, async (ctx) =>
    (await ctx.workspace()).session(),
  ),

  // ----- content -----
  list_entries: tool(
    'The content tree (entry paths, types, titles). Without parent: from the root entries.',
    {
      parent: z.string().optional().describe('Entry path to list below, e.g. "home"'),
      depth: z.number().int().min(1).max(50).optional().describe('Levels to include (default all)'),
    },
    async (ctx, { parent, depth }) => {
      const { repo } = await load(ctx);
      const graph = effectiveGraph(repo.graph, repo.metamodel);
      const roots = parent ? graph.get(parent)?.children : [...graph.keys()].filter((p) => !p.includes('/')).sort();
      if (!roots) throw new HelperError(`Entry "${parent}" does not exist`, { status: 404, code: 'not-found' });
      return tree(repo.metamodel, graph, roots, depth ?? 50);
    },
  ),

  read_entry: tool(
    'One content entry: type, fields and edges by relation (meta.json), Markdown body (index.md), child paths, the edges pointing at it, and its findings. Of an entry based on another: "effective" is all it has, with where each thing comes from under "taken"; "basedOnIt" lists the entries based on this one.',
    { path: z.string() },
    async (ctx, { path }) => {
      const { repo, findings } = await load(ctx);
      const graph = effectiveGraph(repo.graph, repo.metamodel);
      const whole = graph.get(path)!;
      // One without a file says nothing itself.
      const e = repo.graph.get(path) ?? (whole && { path, type: whole.type, basedOn: whole.basedOn, echo: true, fields: {}, relations: {}, body: '', children: [] });
      if (!e) throw new HelperError(`Entry "${path}" does not exist`, { status: 404, code: 'not-found' });
      const dir = entryDir(repo.config, path);
      const incoming = [...repo.graph.values()].flatMap((src) =>
        Object.entries(src.relations).flatMap(([relation, edges]) => edges.filter((x) => x.to === path).map(() => ({ from: src.path, relation }))),
      );
      const effective = whole.taken && { fields: whole.fields, body: whole.body, relations: whole.relations, children: whole.children, taken: whole.taken };
      return { ...e, ...(effective ? { effective } : {}), basedOnIt: basedOnIt(graph, path), incoming, files: { meta: joinPath(dir, META_FILE), body: joinPath(dir, INDEX_FILE) }, findings: entryFindings(findings, repo, path) };
    },
  ),

  create_entry: tool(
    'Creates a content entry: the folder <parent>/<name> with meta.json and index.md, as the Studio does. Returns its findings.',
    {
      parent: z.string().describe('Parent entry path, "" for a root entry'),
      name: z.string().describe('Folder name: a lower-case slug, e.g. "news"'),
      type: z.string().describe('Content type name, e.g. "Page"'),
      fields: fieldsSchema.optional(),
      relations: edgesInput.optional(),
      body: z.string().optional().describe('Markdown body (index.md)'),
      ...basedInput,
    },
    async (ctx, { parent, name, type, fields, relations, body, ...based }) => {
      const ws = await ctx.workspace();
      const config = await ws.readConfig();
      const { repo: was } = await load(ctx);
      const there = effectiveGraph(was.graph, was.metamodel);
      for (const p of [parent, based.basedOn]) if (p) await makeOwn(ws.fs, config, there, p);
      const edges = Object.fromEntries(Object.entries(relations ?? {}).map(([n, list]) => [n, toEdges(list)]));
      const path = await createEntry(ws.fs, config, parent, name, type, fields ?? {}, body ?? '', undefined, edges, basedOf(based));
      const { repo, findings } = await load(ctx);
      const dir = entryDir(config, path);
      return { path, files: [joinPath(dir, META_FILE), joinPath(dir, INDEX_FILE)], ...summarize(entryFindings(findings, repo, path)) };
    },
  ),

  update_entry: tool(
    'Changes a content entry: fields are merged into meta.json (unset removes fields), relations replace the edges of the relations named (an empty list removes them), body replaces index.md. An entry based on another holds only what differs: what is unset or removed comes from its base again. Returns its findings.',
    {
      path: z.string(),
      fields: fieldsSchema.optional().describe('Fields to set (merged with the existing ones)'),
      unset: z.array(z.string()).optional().describe('Field names to remove'),
      relations: edgesInput.optional(),
      body: z.string().optional().describe('New Markdown body'),
      type: z.string().optional().describe('New content type'),
      ...basedInput,
    },
    async (ctx, { path, fields, unset, relations, body, type, ...based }) => {
      const { ws, repo: before } = await loadOwn(ctx, path);
      const e = before.graph.get(path);
      if (!e) throw new HelperError(`Entry "${path}" does not exist`, { status: 404, code: 'not-found' });
      const next = { ...e.fields, ...(fields ?? {}) };
      for (const k of unset ?? []) delete next[k];
      const edges: Record<string, Edge[]> = { ...e.relations };
      for (const [n, list] of Object.entries(relations ?? {})) {
        if (list.length) edges[n] = toEdges(list);
        else delete edges[n];
      }
      const files = await writeEntry(ws.fs, before.config, { path, type: type ?? e.type, fields: next, body: body ?? e.body, ...(e.order === undefined ? {} : { order: e.order }), relations: edges, ...basedOf(based) });
      const { repo, findings } = await load(ctx);
      return { path, files, ...summarize(entryFindings(findings, repo, path)) };
    },
  ),

  set_edges: tool(
    'Sets the edges of one relation of an entry (meta.json "relations".<relation>): the target paths, or {to, props} with edge properties, in order; an empty list removes them. Of an entry based on another these are its own edges; what comes from its base is changed with "overrides" of update_entry. Returns the entry\'s findings.',
    {
      path: z.string().describe('The source entry'),
      relation: z.string().describe('The relation type name, e.g. "author"'),
      edges: z.array(edgeInput),
    },
    async (ctx, { path, relation, edges }) => {
      validateEntryPath(path);
      const { ws, repo: before } = await loadOwn(ctx, path);
      if (!before.graph.has(path)) throw new HelperError(`Entry "${path}" does not exist`, { status: 404, code: 'not-found' });
      const file = await setEdges(ws.fs, before.config, before.graph, path, relation, toEdges(edges));
      const { repo, findings } = await load(ctx);
      return { path, relation, files: [file], ...summarize(entryFindings(findings, repo, path)) };
    },
  ),

  delete_entry: tool(
    'Deletes a content entry with its child entries; refused while others are based on it. One that its parent has because the parent\'s base holds it is hidden in the parent. Returns the findings the deletion caused (e.g. broken links to it).',
    { path: z.string() },
    async (ctx, { path }) => {
      validateEntryPath(path);
      const { ws, repo: before, findings: was } = await load(ctx);
      const graph = effectiveGraph(before.graph, before.metamodel);
      /** The one that would have it again from its base. */
      const owner = standsIn(graph, before.metamodel, path);
      const hide = async () => {
        if (!owner) return;
        await makeOwn(ws.fs, before.config, graph, owner);
        const { repo } = await load(ctx);
        const e = repo.graph.get(owner)!;
        const name = containmentOf(repo.metamodel)!.name;
        const over = e.overrides?.[name] ?? {};
        await writeEntry(ws.fs, repo.config, { ...e, overrides: { ...e.overrides, [name]: { ...over, hide: [...(over.hide ?? []), graph.get(path)!.basedOn!] } } });
      };
      if (graph.get(path)?.echo) {
        await hide();
        const { findings } = await load(ctx);
        return { deleted: [path], hiddenIn: owner, ...summarize(newFindings(was, findings)) };
      }
      if (!before.graph.has(path)) throw new HelperError(`Entry "${path}" does not exist`, { status: 404, code: 'not-found' });
      const removed = [...before.graph.keys()].filter((p) => p === path || p.startsWith(path + '/'));
      const needing = removed.flatMap((p) => basedOnIt(before.graph, p)).filter((p) => !removed.includes(p));
      if (needing.length) throw new HelperError(`"${path}" cannot be deleted: ${needing.map((p) => `"${p}"`).join(', ')} ${needing.length === 1 ? 'is' : 'are'} based on it`, { status: 409, code: 'in-use' });
      await deleteEntry(ws.fs, before.config, path);
      await hide();
      const { findings } = await load(ctx);
      return { deleted: removed, ...summarize(newFindings(was, findings)) };
    },
  ),

  move_entry: tool(
    'Renames an entry\'s folder or moves it under another entry ("" for the root), with its child entries, as the Studio does: every edge and view that names it, or what is in it, follows. Refused where the model does not let the new parent hold it, or the name is taken. Taking an entry out of the one it belongs to, sharing it or giving it to another one is a move and then set_edges on the one that holds it; making an entry a prototype is update_entry with abstract and then a move to where it may stand. Returns the new path, the files written and the findings.',
    {
      path: z.string().describe('The entry to move, e.g. "home/blog/post-1"'),
      parent: z.string().describe('The new parent entry path, "" for a root entry; its present parent to rename only'),
      name: z.string().optional().describe('The new folder name (default: the present one)'),
      index: z.number().int().min(0).optional().describe('Its place among its new siblings (default: by its order)'),
    },
    async (ctx, { path, parent, name, index }) => {
      validateEntryPath(path);
      const { ws, repo: was, findings: before } = await load(ctx);
      const had = effectiveGraph(was.graph, was.metamodel);
      if (!had.has(path)) throw new HelperError(`Entry "${path}" does not exist`, { status: 404, code: 'not-found' });
      if (parent && !had.has(parent)) throw new HelperError(`Entry "${parent}" does not exist`, { status: 404, code: 'not-found' });
      // One that has no file yet (its parent holds it because its base does) gets one, and so does such a parent.
      for (const p of [path, parent]) if (p) await makeOwn(ws.fs, was.config, had, p);
      const { repo } = await load(ctx);
      const graph = effectiveGraph(repo.graph, repo.metamodel);
      /** The one that held it because of its base would have it from there again. */
      const owner = standsIn(graph, repo.metamodel, path);
      const held = graph.get(path)?.basedOn;
      let moved;
      try {
        moved = await moveEntry(ws.fs, repo.config, repo.metamodel, new Map([...repo.graph].map(([k, e]) => [k, { ...e, children: [...e.children] }])), path, parent, { ...(name === undefined ? {} : { name }), ...(index === undefined ? {} : { index }) });
      } catch (e) {
        const message = (e as Error).message;
        throw new HelperError(message, { status: /already exists/.test(message) ? 409 : 400, code: /already exists/.test(message) ? 'exists' : 'invalid-move' });
      }
      const files = [...moved.files];
      if (owner && owner !== parent && held) {
        const { repo: now } = await load(ctx);
        const e = now.graph.get(owner)!;
        const rel = containmentOf(now.metamodel)!.name;
        const over = e.overrides?.[rel] ?? {};
        files.push(...(await writeEntry(ws.fs, now.config, { ...e, overrides: { ...e.overrides, [rel]: { ...over, hide: [...(over.hide ?? []), held] } } })));
      }
      // Views that start at it, or at what is in it, follow.
      const after = pathsAfter(graph, path, moved.path);
      for (const view of Object.values(repo.views)) {
        const text = JSON.stringify(view);
        const next = JSON.parse(text, (key, value: unknown) => ((key === 'entry' || key === 'is') && typeof value === 'string' ? after(value) : value)) as ViewDefinition;
        if (JSON.stringify(next) !== text) files.push(await writeView(ws.fs, repo.config, next));
      }
      const { findings } = await load(ctx);
      return { path: moved.path, files, rewritten: moved.rewritten, ...summarize(newFindings(before, findings)) };
    },
  ),

  set_child_order: tool(
    'Puts the child entries of an entry ("" for the root entries) in the order given, as dragging them in the Studio does: meta.json "order" 1, 2, 3... Every child that has a file is listed once. Returns the files written.',
    {
      parent: z.string().describe('The parent entry path, "" for the root entries'),
      children: z.array(z.string()).describe('Every child entry path, in the new order'),
    },
    async (ctx, { parent, children }) => {
      const { ws, repo } = await load(ctx);
      if (parent && !repo.graph.has(parent)) throw new HelperError(`Entry "${parent}" does not exist`, { status: 404, code: 'not-found' });
      try {
        return { parent, files: await reorderChildren(ws.fs, repo.config, repo.graph, parent, children) };
      } catch (e) {
        throw new HelperError((e as Error).message, { code: 'invalid-order' });
      }
    },
  ),

  // ----- metamodel -----
  read_metamodel: tool(
    'The metamodel graph: its content types (model/types/*.json) and relation types (model/relations/*.json, the containment among them), or one content type or relation type.',
    { type: z.string().optional(), relation: z.string().optional() },
    async (ctx, { type, relation }) => {
      const { repo } = await load(ctx);
      if (relation) {
        const r = repo.metamodel.relations[relation];
        if (!r) throw new HelperError(`Relation type "${relation}" does not exist`, { status: 404, code: 'not-found' });
        return r;
      }
      if (!type) {
        return {
          types: Object.values(repo.metamodel.types).sort((a, b) => a.name.localeCompare(b.name)),
          relations: Object.values(repo.metamodel.relations).sort((a, b) => a.name.localeCompare(b.name)),
        };
      }
      const t = repo.metamodel.types[type];
      if (!t) throw new HelperError(`Content type "${type}" does not exist`, { status: 404, code: 'not-found' });
      return t;
    },
  ),

  write_content_type: tool(
    'Creates or replaces a content type (model/types/<name>.json). Returns its findings and the migrations its breaking changes need (compared with HEAD).',
    { type: contentTypeSchema },
    async (ctx, { type }) => {
      checkName('content type', type.name);
      const ws = await ctx.workspace();
      const config = await ws.readConfig();
      const file = await writeContentType(ws.fs, config, type as ContentType);
      const { repo, findings } = await load(ctx);
      let migration: unknown;
      try {
        if (await ws.git.isRepository()) migration = (await planMigration(ctx, 'HEAD')).proposals.filter((p) => 'type' in p.change && isA(repo.metamodel, p.change.type, type.name));
      } catch {
        migration = undefined;
      }
      return { file, ...summarize(typeFindings(findings, repo, type.name)), migrations: migration ?? [] };
    },
  ),

  delete_content_type: tool(
    'Deletes a content type. Returns the findings the deletion caused (entries of that type, references to it).',
    { name: z.string() },
    async (ctx, { name }) => {
      checkName('content type', name);
      const { ws, repo: before, findings: was } = await load(ctx);
      if (!before.metamodel.types[name]) throw new HelperError(`Content type "${name}" does not exist`, { status: 404, code: 'not-found' });
      await deleteContentType(ws.fs, before.config, name);
      const { findings } = await load(ctx);
      return { deleted: name, ...summarize(newFindings(was, findings)) };
    },
  ),

  write_relation_type: tool(
    'Creates or replaces a relation type (model/relations/<name>.json): the pairs of content types it joins, many, required, inverse name, edge properties; kind "containment" is the folder tree. Returns its findings (and those of the edges it now rejects) and the migrations a removed relation needs.',
    { relation: relationTypeSchema },
    async (ctx, { relation }) => {
      checkName('relation type', relation.name);
      const ws = await ctx.workspace();
      const file = await writeRelationType(ws.fs, await ws.readConfig(), relation as RelationType);
      const { repo, findings } = await load(ctx);
      return { file, ...summarize(relationFindings(findings, repo, relation.name)) };
    },
  ),

  delete_relation_type: tool(
    'Deletes a relation type. Returns the findings the deletion caused (entries still holding its edges, views following it) and the migrations proposed for them (rename to another relation, or remove the edges).',
    { name: z.string() },
    async (ctx, { name }) => {
      checkName('relation type', name);
      const { ws, repo: before, findings: was } = await load(ctx);
      if (!before.metamodel.relations[name]) throw new HelperError(`Relation type "${name}" does not exist`, { status: 404, code: 'not-found' });
      await deleteRelationType(ws.fs, before.config, name);
      const { repo, findings } = await load(ctx);
      const migrations = proposeMigrations(before.metamodel, repo.metamodel, repo.graph).filter((p) => p.change.kind === 'relation-removed' && p.change.relation === name);
      return { deleted: name, ...summarize(newFindings(was, findings)), migrations };
    },
  ),

  migrate_relations: tool(
    'Converts the format before relation types (reference fields, "children" lists of content types) into relation types, the containment "contains" and edges in each meta.json, as "foligraph migrate relations" does. dryRun returns the plan without writing.',
    { dryRun: z.boolean().optional() },
    async (ctx, { dryRun }) => {
      const { ws, repo: before } = await load(ctx);
      if (dryRun) {
        return { plan: planRelationMigration(before.metamodel, before.graph, before.views), files: [] };
      }
      const { plan, files } = await migrateRelations(ws.fs, before);
      const { findings } = await load(ctx);
      return { plan, files, ...summarize(findings) };
    },
  ),

  plan_migration: tool(
    'Compares the metamodel at a git revision (default HEAD; e.g. "main") with the working copy and proposes migrations for the entries its breaking changes affect.',
    { against: z.string().optional().describe('Git revision, default "HEAD"') },
    async (ctx, { against }) => planMigration(ctx, against ?? 'HEAD'),
  ),

  apply_migration: tool(
    'Applies one migration (rename / default / remove of a field, or rename-relation / remove-relation of the edges of a removed relation type) to the entries it concerns (or only the given ones) and returns their findings.',
    { op: migrationOp, only: z.array(z.string()).optional().describe('Entry paths; omitted = every affected entry') },
    async (ctx, { op, only }) => {
      const { ws, repo: before } = await load(ctx);
      const files = await writeMigration(ws.fs, before.config, op as MigrationOp, before.graph, only);
      const changed = [...new Set(files.map((f) => f.slice(before.config.contentDir.length + 1).replace(/\/[^/]+$/, '')))];
      const { repo, findings } = await load(ctx);
      return { changed, files, ...summarize(changed.flatMap((p) => entryFindings(findings, repo, p))) };
    },
  ),

  // ----- views -----
  list_views: tool('The view definitions (views/*.json): name, description, root and variants.', {}, async (ctx) => {
    const { repo } = await load(ctx);
    return Object.values(repo.views)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((v) => ({ name: v.name, description: v.description, root: v.root, variants: variantNames(v) }));
  }),

  read_view: tool('One view definition.', { name: z.string() }, async (ctx, { name }) => {
    const { repo } = await load(ctx);
    const v = repo.views[name];
    if (!v) throw new HelperError(`View "${name}" does not exist`, { status: 404, code: 'not-found' });
    return v;
  }),

  write_view: tool('Creates or replaces a view definition (views/<name>.json). Returns its findings.', { view: viewSchema }, async (ctx, { view }) => {
    checkName('view', view.name);
    const ws = await ctx.workspace();
    const file = await writeView(ws.fs, await ws.readConfig(), view as unknown as ViewDefinition);
    const { repo, findings } = await load(ctx);
    return { file, ...summarize(viewFindings(findings, repo, view.name)) };
  }),

  delete_view: tool('Deletes a view definition.', { name: z.string() }, async (ctx, { name }) => {
    checkName('view', name);
    const { ws, repo } = await load(ctx);
    if (!repo.views[name]) throw new HelperError(`View "${name}" does not exist`, { status: 404, code: 'not-found' });
    await deleteView(ws.fs, repo.config, name);
    return { deleted: name };
  }),

  preview_view: tool(
    'Resolves a view on the working copy into its denormalized tree (the targets of followed relations embedded under "relations", edge properties under "edge"), as it would be published. Give a saved view by name, or an unsaved definition.',
    {
      name: z.string().optional(),
      view: viewSchema.optional().describe('An unsaved view definition to preview'),
      variant: z.string().optional().describe('Variant name, default "full"'),
    },
    async (ctx, { name, view, variant }) => {
      const { repo } = await load(ctx);
      const def = (view as unknown as ViewDefinition | undefined) ?? (name ? repo.views[name] : undefined);
      if (!def) throw new HelperError(name ? `View "${name}" does not exist` : 'Give a view name or a view definition', { status: 404, code: 'not-found' });
      const r = resolveView(def, repo.graph, repo.metamodel, variantOptions(def, variant ?? 'full'));
      return { view: def.name, variant: variant ?? 'full', document: r.document, entries: [...r.deps].sort() };
    },
  ),

  // ----- validation -----
  validate: tool(
    'Validates the working copy (metamodel, views, content, links, assets) as the Studio and the CI Check Run do; optionally only the findings of one entry.',
    { entry: z.string().optional() },
    async (ctx, { entry }) => {
      const { repo, findings } = await load(ctx);
      return summarize(entry ? entryFindings(findings, repo, entry) : findings);
    },
  ),

  // ----- assets -----
  upload_asset: tool(
    'Uploads a local file to the asset store (foligraph.config.json assets.store) with the local AWS credentials under its content-hash key; optionally writes the key into an asset field of an entry.',
    {
      file: z.string().describe('Path of the local file (absolute, or relative to the working copy)'),
      entry: z.string().optional(),
      field: z.string().optional().describe('Asset field to write the key into (appended if the field holds a list)'),
    },
    async (ctx, { file, entry, field }) => {
      const ws = await ctx.workspace();
      const abs = isAbsolute(file) ? file : resolve(ctx.root, file);
      const bytes = new Uint8Array(await fsp.readFile(abs));
      const uploaded = await ws.uploadAsset(bytes, basename(abs));
      if (!entry || !field) return uploaded;
      const { repo: before } = await load(ctx);
      const e = before.graph.get(entry);
      if (!e) throw new HelperError(`Entry "${entry}" does not exist`, { status: 404, code: 'not-found' });
      const def = fieldsOf(before.metamodel, e.type).find((f) => f.name === field);
      const value: FieldValue = def?.many ? [...(Array.isArray(e.fields[field]) ? (e.fields[field] as FieldValue[]) : []), uploaded.key] : uploaded.key;
      await writeEntry(ws.fs, before.config, { ...e, fields: { ...e.fields, [field]: value } });
      const { repo, findings } = await load(ctx);
      return { ...uploaded, entry, field, ...summarize(entryFindings(findings, repo, entry)) };
    },
  ),

  // ----- changes -----
  list_changes: tool('The changes (branches change/*), with their state (draft, in-review, closed, merged) and review request.', {}, async (ctx) =>
    (await ctx.workspace()).listChanges(),
  ),

  start_change: tool('Starts a change: the branch change/<name> from main, checked out. Edits are then committed there, never on main.', { name: changeName }, async (ctx, { name }) =>
    (await ctx.workspace()).startChange(name),
  ),

  checkout_branch: tool('Switches the working copy to main or to a change branch.', { branch: z.string().describe('"main" or "change/<name>"') }, async (ctx, { branch }) =>
    (await ctx.workspace()).checkout(branch),
  ),

  commit_changes: tool(
    'Commits the edits of the working copy (or only the given paths) on the current change branch and pushes it with the local git credentials. Returns the commit and the validation summary of the working copy.',
    {
      message: z.string(),
      paths: z.array(z.string()).optional(),
      push: z.boolean().optional().describe('Push after the commit (default true)'),
    },
    async (ctx, { message, paths, push }) => {
      const ws = await ctx.workspace();
      const req: { message: string; paths?: string[]; push?: boolean } = { message };
      if (paths) req.paths = paths;
      if (push !== undefined) req.push = push;
      const result = await ws.commit(req);
      const { findings } = await load(ctx);
      return { ...result, ...summarize(findings) };
    },
  ),

  submit_change: tool(
    'Submits a change for review: pushes its branch and opens a pull/merge request to main in the git hosting (token from gh/glab or the environment).',
    { name: changeName, title: z.string(), body: z.string().optional() },
    async (ctx, { name, title, body }) => (await ctx.workspace()).submit(name, body ? { title, body } : { title }),
  ),

  get_review_request: tool('The review request of a change: state, reviews, missing approvals, comments, checks (with the Foligraph findings), mergeability. null if none.', { name: changeName }, async (ctx, { name }) =>
    (await ctx.workspace()).review(name),
  ),

  update_change: tool('Merges main into the change branch; reports field-level conflicts if any (resolve them with resolve_conflicts).', { name: changeName }, async (ctx, { name }) =>
    (await ctx.workspace()).update(name),
  ),

  merge_change: tool('Merges the change\'s review request in the git hosting (if approvals and checks allow it) and deletes its branch.', { name: changeName }, async (ctx, { name }) =>
    (await ctx.workspace()).merge(name),
  ),

  discard_change: tool('Discards a change: closes its review request and deletes its branch (uncommitted edits are kept in a git stash).', { name: changeName }, async (ctx, { name }) =>
    (await ctx.workspace()).discard(name),
  ),

  reopen_change: tool('Reopens a closed review request; refused when the change\'s branch is gone (a discarded change stays closed).', { name: changeName }, async (ctx, { name }) =>
    (await ctx.workspace()).reopen(name),
  ),

  read_change_files: tool(
    'The content, model, view and config files of a change as they are on its branch (at "head", with what is not committed yet when it is checked out) or in the version of main it began from (at "base"), and the other files it changes: what the Studio compares a change with.',
    { name: changeName, at: z.enum(['base', 'head']).describe('"head": the change; "base": where it left main') },
    async (ctx, { name, at }) => (await ctx.workspace()).changeFiles(name, at),
  ),
  list_conflicts: tool('The conflicts of the merge of main into the change: entry, field ("body" for index.md, "" for a whole file), our and their value.', { name: changeName }, async (ctx, { name }) =>
    (await ctx.workspace()).conflicts(name),
  ),

  resolve_conflicts: tool(
    'Resolves conflicts with the picked values (per file and field), commits the merge when none is left and pushes. A null value removes the field (or deletes the file for field "" / "body").',
    {
      name: changeName,
      resolutions: z.array(z.object({ file: z.string(), field: z.string(), value: z.unknown() })),
    },
    async (ctx, { name, resolutions }) =>
      (await ctx.workspace()).resolve(name, { resolutions: resolutions.map((r) => ({ file: r.file, field: r.field, value: r.value ?? null })) }),
  ),
};

export type ToolName = keyof typeof toolDefinitions;

/** The tool handlers as plain functions over one working copy (no transport). */
export function createTools(options: WorkspaceOptions | ToolContext): { [K in ToolName]: (args?: Record<string, unknown>) => Promise<unknown> } {
  const ctx = 'workspace' in options && typeof options.workspace === 'function' ? (options as ToolContext) : createContext(options as WorkspaceOptions);
  const out = {} as { [K in ToolName]: (args?: Record<string, unknown>) => Promise<unknown> };
  for (const [name, def] of Object.entries(toolDefinitions) as [ToolName, ToolDefinition][]) {
    const schema = z.object(def.input);
    out[name] = async (args = {}) => def.handler(ctx, schema.parse(args));
  }
  return out;
}
