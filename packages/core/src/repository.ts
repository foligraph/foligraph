/**
 * Content Format: reads and writes a working copy (content entry folders,
 * the metamodel and the view definition JSON files) over a FileSystem port.
 */
import { FsNotFoundError, joinPath, parentPath, type FileSystem } from './fs.js';
import { basedFrom, tidyBased } from './based.js';
import {
  DEFAULT_CONFIG,
  type Based,
  type FoligraphConfig,
  type ContentEntry,
  type ContentGraph,
  type ContentType,
  type Edge,
  type EntryMeta,
  edgesFromJson,
  edgesToJson,
  type RelationType,
  type FieldValue,
  type Finding,
  type Metamodel,
  type ViewDefinition,
} from './types.js';

export const CONFIG_FILE = 'foligraph.config.json';
/**
 * The name the configuration had before the project was named Foligraph: deprecated. A repository
 * that still has it works as before, and every check warns, until OLD_CONFIG_REMOVED_IN.
 */
export const OLD_CONFIG_FILE = 'cms.config.json';
/** The release from which cms.config.json is no longer read. */
export const OLD_CONFIG_REMOVED_IN = '1.0.0';
/** Whether a file of the repository is its configuration, under either name. */
export const isConfigFile = (file: string) => file === CONFIG_FILE || file === OLD_CONFIG_FILE;
export const INDEX_FILE = 'index.md';
export const META_FILE = 'meta.json';

export interface RawJsonFile {
  file: string;
  data: unknown;
}

export interface Repository {
  config: FoligraphConfig;
  metamodel: Metamodel;
  views: Record<string, ViewDefinition>;
  graph: ContentGraph;
  /** The JSON files as parsed, for schema validation. */
  raw: { types: RawJsonFile[]; relations: RawJsonFile[]; views: RawJsonFile[]; metas: RawJsonFile[] };
  /** Problems found while reading: unparsable JSON, folder format. */
  findings: Finding[];
}

export function stableJson(value: unknown): string {
  return JSON.stringify(value, null, 2) + '\n';
}

export async function readConfig(fs: FileSystem): Promise<FoligraphConfig> {
  const file = (await fs.exists(CONFIG_FILE)) ? CONFIG_FILE : (await fs.exists(OLD_CONFIG_FILE)) ? OLD_CONFIG_FILE : null;
  if (!file) return { ...DEFAULT_CONFIG };
  const user = JSON.parse(await fs.readText(file)) as Partial<FoligraphConfig>;
  return {
    ...DEFAULT_CONFIG,
    ...user,
    assets: { ...DEFAULT_CONFIG.assets, ...user.assets },
    publish: { ...DEFAULT_CONFIG.publish, ...user.publish },
  };
}

async function readJsonFile(fs: FileSystem, file: string, findings: Finding[]): Promise<unknown> {
  try {
    return JSON.parse(await fs.readText(file));
  } catch (e) {
    findings.push({
      code: 'json.parse',
      severity: 'error',
      file,
      message: `${file} is not valid JSON: ${(e as Error).message}`,
    });
    return undefined;
  }
}

async function listOrEmpty(fs: FileSystem, dir: string) {
  try {
    return await fs.list(dir);
  } catch (e) {
    if (e instanceof FsNotFoundError) return [];
    throw e;
  }
}

/** The relation types' folder: config.relationsDir, else "relations" beside the types folder (model/types → model/relations). */
export function relationsDirOf(config: FoligraphConfig): string {
  return config.relationsDir ?? joinPath(parentPath(config.typesDir), 'relations');
}

export async function readMetamodel(
  fs: FileSystem,
  config: FoligraphConfig,
  findings: Finding[] = [],
): Promise<{ metamodel: Metamodel; raw: RawJsonFile[]; rawRelations: RawJsonFile[] }> {
  const types: Record<string, ContentType> = {};
  const relations: Record<string, RelationType> = {};
  const raw: RawJsonFile[] = [];
  const rawRelations: RawJsonFile[] = [];
  for (const f of await listOrEmpty(fs, config.typesDir)) {
    if (f.kind !== 'file' || !f.name.endsWith('.json')) continue;
    const file = joinPath(config.typesDir, f.name);
    const data = await readJsonFile(fs, file, findings);
    if (data === undefined) continue;
    raw.push({ file, data });
    const t = data as ContentType;
    if (t && typeof t.name === 'string' && Array.isArray(t.fields)) types[t.name] = t;
  }
  const dir = relationsDirOf(config);
  for (const f of await listOrEmpty(fs, dir)) {
    if (f.kind !== 'file' || !f.name.endsWith('.json')) continue;
    const file = joinPath(dir, f.name);
    const data = await readJsonFile(fs, file, findings);
    if (data === undefined) continue;
    rawRelations.push({ file, data });
    const r = data as RelationType;
    if (r && typeof r.name === 'string' && Array.isArray(r.allow)) relations[r.name] = r;
  }
  return { metamodel: { types, relations }, raw, rawRelations };
}

export async function readViews(
  fs: FileSystem,
  config: FoligraphConfig,
  findings: Finding[] = [],
): Promise<{ views: Record<string, ViewDefinition>; raw: RawJsonFile[] }> {
  const views: Record<string, ViewDefinition> = {};
  const raw: RawJsonFile[] = [];
  for (const f of await listOrEmpty(fs, config.viewsDir)) {
    if (f.kind !== 'file' || !f.name.endsWith('.json')) continue;
    const file = joinPath(config.viewsDir, f.name);
    const data = await readJsonFile(fs, file, findings);
    if (data === undefined) continue;
    raw.push({ file, data });
    const v = data as ViewDefinition;
    if (v && typeof v.name === 'string') views[v.name] = v;
  }
  return { views, raw };
}

/**
 * Reads the content tree: each folder under the content folder is an entry
 * with index.md and meta.json; its subfolders are its children.
 */
export async function readContent(
  fs: FileSystem,
  config: FoligraphConfig,
  findings: Finding[] = [],
): Promise<{ graph: ContentGraph; raw: RawJsonFile[] }> {
  const graph: ContentGraph = new Map();
  const raw: RawJsonFile[] = [];

  const walk = async (path: string): Promise<string[]> => {
    const dir = joinPath(config.contentDir, path);
    const items = await listOrEmpty(fs, dir);
    const childDirs = items.filter((i) => i.kind === 'directory').map((i) => i.name).sort();
    const childPaths: string[] = [];
    for (const name of childDirs) {
      const childPath = path ? `${path}/${name}` : name;
      childPaths.push(childPath);
      await readEntryFolder(childPath);
    }
    return childPaths;
  };

  const readEntryFolder = async (path: string) => {
    const dir = joinPath(config.contentDir, path);
    const items = await fs.list(dir);
    const names = new Set(items.filter((i) => i.kind === 'file').map((i) => i.name));
    for (const n of names) {
      if (n !== INDEX_FILE && n !== META_FILE) {
        findings.push({
          code: 'format.extra-file',
          severity: 'error',
          entry: path,
          file: joinPath(dir, n),
          message: `Content folder "${path}" may hold only ${INDEX_FILE}, ${META_FILE} and child folders, not "${n}"`,
        });
      }
    }
    let meta: EntryMeta | undefined;
    if (!names.has(META_FILE)) {
      findings.push({
        code: 'format.missing-meta',
        severity: 'error',
        entry: path,
        file: joinPath(dir, META_FILE),
        message: `Content entry "${path}" has no ${META_FILE}`,
      });
    } else {
      const file = joinPath(dir, META_FILE);
      const data = await readJsonFile(fs, file, findings);
      if (data !== undefined) {
        raw.push({ file, data });
        meta = data as EntryMeta;
      }
    }
    if (!names.has(INDEX_FILE)) {
      findings.push({
        code: 'format.missing-index',
        severity: 'error',
        entry: path,
        file: joinPath(dir, INDEX_FILE),
        message: `Content entry "${path}" has no ${INDEX_FILE}`,
      });
    }
    const body = names.has(INDEX_FILE) ? await fs.readText(joinPath(dir, INDEX_FILE)) : '';
    const children = await walk(path);
    const entry: ContentEntry = {
      path,
      type: typeof meta?.type === 'string' ? meta.type : '',
      fields: meta && typeof meta.fields === 'object' && meta.fields !== null ? meta.fields : {},
      body,
      relations: edgesFromJson(meta?.relations),
      ...basedFrom(meta),
      children: sortSiblings(children, graph),
    };
    if (typeof meta?.order === 'number') entry.order = meta.order;
    graph.set(path, entry);
  };

  await walk('');
  return { graph, raw };
}

export async function readRepository(fs: FileSystem): Promise<Repository> {
  const findings: Finding[] = [];
  const config = await readConfig(fs);
  if (!(await fs.exists(CONFIG_FILE)) && (await fs.exists(OLD_CONFIG_FILE))) {
    findings.push({
      code: 'config.deprecated-name',
      severity: 'warning',
      file: OLD_CONFIG_FILE,
      message: `${OLD_CONFIG_FILE} is the configuration's old name: rename it ${CONFIG_FILE}. The old name is read until Foligraph ${OLD_CONFIG_REMOVED_IN}`,
    });
  }
  const mm = await readMetamodel(fs, config, findings);
  const vw = await readViews(fs, config, findings);
  const ct = await readContent(fs, config, findings);
  return {
    config,
    metamodel: mm.metamodel,
    views: vw.views,
    graph: ct.graph,
    raw: { types: mm.raw, relations: mm.rawRelations, views: vw.raw, metas: ct.raw },
    findings,
  };
}

/** Siblings in their order: those with an "order" first (ascending), then the others by name. */
export function sortSiblings(paths: string[], graph: ContentGraph): string[] {
  return [...paths].sort((a, b) => {
    const oa = graph.get(a)?.order;
    const ob = graph.get(b)?.order;
    if (oa !== undefined && ob !== undefined && oa !== ob) return oa - ob;
    if (oa !== undefined && ob === undefined) return -1;
    if (oa === undefined && ob !== undefined) return 1;
    return a.localeCompare(b);
  });
}

/** The root entries of the content tree (top-level folders), in their order. */
export function rootEntries(graph: ContentGraph): string[] {
  return sortSiblings([...graph.keys()].filter((p) => !p.includes('/')), graph);
}

// ---------- writing ----------

export function entryDir(config: FoligraphConfig, path: string) {
  return joinPath(config.contentDir, path);
}

/** What meta.json holds of an entry, its edges as the graph has them. */
export type MetaOf = { type: string; fields: Record<string, FieldValue>; relations?: Record<string, Edge[]>; order?: number } & Based;

/** meta.json in the folder format's key order: type, order, what it is based on, fields, relations, what it does with those of its base, what it locks. */
export function metaJson(entry: MetaOf): EntryMeta {
  const { basedOn, abstract, overrides, locked } = tidyBased(entry);
  const edges = edgesToJson(entry.relations ?? {});
  return {
    type: entry.type,
    ...(entry.order === undefined ? {} : { order: entry.order }),
    ...(basedOn ? { basedOn } : {}),
    ...(abstract ? { abstract } : {}),
    fields: entry.fields,
    ...(edges ? { relations: edges } : {}),
    ...(overrides ? { overrides } : {}),
    ...(locked ? { locked } : {}),
  };
}

/**
 * Writes an entry's meta.json and index.md (creating the folder). Its order,
 * its edges and what it says of its base stay as they are unless the caller
 * gives new ones.
 */
export async function writeEntry(
  fs: FileSystem,
  config: FoligraphConfig,
  entry: { path: string; body: string } & MetaOf,
): Promise<string[]> {
  validateEntryPath(entry.path);
  const dir = entryDir(config, entry.path);
  await fs.mkdir(dir);
  const metaFile = joinPath(dir, META_FILE);
  let order = entry.order;
  let relations = entry.relations;
  let based: Based = {};
  if (await fs.exists(metaFile)) {
    try {
      const old = JSON.parse(await fs.readText(metaFile)) as EntryMeta;
      if (order === undefined && typeof old.order === 'number') order = old.order;
      if (relations === undefined) relations = edgesFromJson(old.relations);
      based = basedFrom(old);
    } catch {
      /* an unreadable meta.json is replaced */
    }
  }
  // Given as undefined, it is taken out; not given, it stays.
  for (const k of ['basedOn', 'abstract', 'overrides', 'locked'] as const) if (k in entry) based = { ...based, [k]: entry[k] };
  const meta = metaJson({ type: entry.type, fields: entry.fields, relations: relations ?? {}, ...(order === undefined ? {} : { order }), ...based });
  const indexFile = joinPath(dir, INDEX_FILE);
  await fs.writeText(metaFile, stableJson(meta));
  await fs.writeText(indexFile, entry.body.endsWith('\n') || entry.body === '' ? entry.body : entry.body + '\n');
  return [metaFile, indexFile];
}

/** Creates a new entry under a parent ("" for a root entry). Fails if it exists. */
export async function createEntry(
  fs: FileSystem,
  config: FoligraphConfig,
  parent: string,
  name: string,
  type: string,
  fields: Record<string, FieldValue> = {},
  body = '',
  order?: number,
  relations: Record<string, Edge[]> = {},
  based: Based = {},
): Promise<string> {
  const path = parent ? `${parent}/${name}` : name;
  validateEntryPath(path);
  if (parent && !(await fs.exists(joinPath(entryDir(config, parent), META_FILE)))) {
    throw new Error(`Parent entry "${parent}" does not exist`);
  }
  if (await fs.exists(entryDir(config, path))) throw new Error(`Entry "${path}" already exists`);
  await writeEntry(fs, config, { path, type, fields, body, ...(order === undefined ? {} : { order }), relations, ...based });
  return path;
}

export async function deleteEntry(fs: FileSystem, config: FoligraphConfig, path: string) {
  validateEntryPath(path);
  await fs.remove(entryDir(config, path));
}

const SEGMENT = /^[a-z0-9][a-z0-9._-]*$/;

/** Entry paths are lower-case slugs separated by "/", e.g. "blog/post-1". */
export function validateEntryPath(path: string) {
  if (!path || path.split('/').some((s) => !SEGMENT.test(s))) {
    throw new Error(`Invalid entry path "${path}": use lower-case slugs separated by "/"`);
  }
}

const NAME = /^[A-Za-z][A-Za-z0-9_-]*$/;

/** Content type and view names become file names: letters, digits, "_" and "-" only. */
export function validateName(name: string, what = 'name') {
  if (!NAME.test(name)) throw new Error(`Invalid ${what} "${name}": start with a letter, then letters, digits, "_" or "-"`);
}

export async function writeContentType(fs: FileSystem, config: FoligraphConfig, type: ContentType) {
  validateName(type.name, 'content type name');
  const file = joinPath(config.typesDir, `${type.name}.json`);
  await fs.writeText(file, stableJson(type));
  return file;
}

export async function deleteContentType(fs: FileSystem, config: FoligraphConfig, name: string) {
  validateName(name, 'content type name');
  await fs.remove(joinPath(config.typesDir, `${name}.json`));
}

export async function writeRelationType(fs: FileSystem, config: FoligraphConfig, relation: RelationType) {
  validateName(relation.name, 'relation type name');
  const file = joinPath(relationsDirOf(config), `${relation.name}.json`);
  await fs.writeText(file, stableJson(relation));
  return file;
}

export async function deleteRelationType(fs: FileSystem, config: FoligraphConfig, name: string) {
  validateName(name, 'relation type name');
  await fs.remove(joinPath(relationsDirOf(config), `${name}.json`));
}

export async function writeView(fs: FileSystem, config: FoligraphConfig, view: ViewDefinition) {
  validateName(view.name, 'view name');
  const file = joinPath(config.viewsDir, `${view.name}.json`);
  await fs.writeText(file, stableJson(view));
  return file;
}

export async function deleteView(fs: FileSystem, config: FoligraphConfig, name: string) {
  validateName(name, 'view name');
  await fs.remove(joinPath(config.viewsDir, `${name}.json`));
}

export { parentPath };
