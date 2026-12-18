/**
 * Every edit of the Studio, as a change of files: an entry's values, text
 * and links, entries made, moved and deleted, the metamodel, the views. Each
 * reads the files it changes first, so what someone else wrote in them
 * meanwhile stays. Written through a Recorder, so each can be undone.
 */
import {
  alwaysOwn,
  backToBase,
  basedFrom,
  basedOnIt,
  breaches,
  canBase,
  canContain,
  livesInOwner,
  compositionsFrom,
  deleteContentType,
  deleteRelationType,
  deleteView,
  edgesFromJson,
  edgesToTake,
  entryDir,
  INDEX_FILE,
  joinPath,
  mapBased,
  mergeEdges,
  META_FILE,
  metaJson,
  moveEntry,
  ownerOf,
  ownsType,
  readRepository,
  relationsDirOf,
  reorderChildren,
  splitOff,
  stableJson,
  targetTypesOf,
  validateMetamodel,
  writeContentType,
  writeEntry,
  writeMigration,
  writeRelationType,
  writeView,
  type Based,
  type FoligraphConfig,
  type ContentEntry,
  type ContentGraph,
  type Edge,
  type EntryMeta,
  type FieldValue,
  type FileSystem,
  type Finding,
  type Metamodel,
  type MigrationOp,
  type Override,
  followed,
  hasRoom,
  makeOwn,
  pathsAfter,
  type ViewDefinition,
  type ViewStep,
} from '@foligraph/core';
import { placeEdge, withEdge, withoutEdge } from './content';
import { entryName, homeOf, newFields } from './create';
import { StudioGraph } from './graph';
import { cleanMetamodel, splitInto, splitsOf } from './model';
import { partHome } from './parts';
import { lower, some } from './words';

/** What an edit works on. */
export interface Draft {
  fs: FileSystem;
  config: FoligraphConfig;
  g: StudioGraph;
  views: Record<string, ViewDefinition>;
}

/** An entry as its file says it: of one based on another, only what differs. */
interface Meta extends Based {
  type: string;
  order?: number;
  fields: Record<string, FieldValue>;
  relations: Record<string, Edge[]>;
}

async function patchMeta(d: Draft, path: string, change: (m: Meta) => Meta): Promise<void> {
  await makeOwn(d.fs, d.config, d.g.entries, path);
  const file = joinPath(entryDir(d.config, path), META_FILE);
  const raw = JSON.parse(await d.fs.readText(file)) as EntryMeta;
  const was: Meta = { type: raw.type, ...(raw.order === undefined ? {} : { order: raw.order }), fields: raw.fields ?? {}, relations: edgesFromJson(raw.relations), ...basedFrom(raw) };
  const next = change(was);
  const locks = next.basedOn && next.basedOn === was.basedOn ? d.g.entry(path)?.taken?.locks : undefined;
  if (locks) {
    const broken = (m: Meta) => breaches(d.g.mm, { ...m, body: '' }, locks);
    const known = new Set(broken(was).map(json));
    const [hit] = broken(next).filter((b) => !known.has(json(b)));
    if (hit) throw new Error(`${d.g.name(hit.by)} locks ${hit.to ? d.g.name(hit.to) : 'it'} for what is based on it. Unlock it there, or change it there.`);
  }
  await d.fs.writeText(file, stableJson(metaJson(next)));
}

/** The base of an entry, with what comes from its own one. One made in this edit is not in the graph yet. */
const baseFor = (d: Draft, path: string, m: Based): ContentEntry | undefined => {
  const base = d.g.entries.has(path) ? d.g.base(path) : m.basedOn;
  return base ? d.g.entry(base) : undefined;
};

/** Sets a field's value; undefined takes it out, and what the base says shows again. What the base says too is not kept twice. */
export const setField = (d: Draft, path: string, field: string, value: FieldValue | undefined) =>
  patchMeta(d, path, (m) => {
    const fields = { ...m.fields };
    const same = (d.g.standsIn(path) !== null || !alwaysOwn(d.g.mm, m.type).has(field)) && value !== undefined && json(baseFor(d, path, m)?.fields[field]) === json(value);
    if (value === undefined || value === '' || same) delete fields[field];
    else fields[field] = value;
    return { ...m, fields };
  });

export async function setBody(d: Draft, path: string, body: string): Promise<void> {
  const tidy = (s: string) => (s.trim() === '' ? '' : `${s.replace(/\s+$/, '')}\n`);
  const text = tidy(body);
  await makeOwn(d.fs, d.config, d.g.entries, path);
  const from = baseFor(d, path, d.g.laid.get(path) ?? {})?.body;
  const own = from !== undefined && tidy(from) === text ? '' : text;
  const by = d.g.entry(path)?.taken?.locks.fields.body;
  if (own && by) throw new Error(`${d.g.name(by)} locks the text for what is based on it.`);
  await d.fs.writeText(joinPath(entryDir(d.config, path), INDEX_FILE), own);
}

/** Changes the links an entry has, those from its base among them: what it has to say of them for that is written. */
const changeEdges = (d: Draft, path: string, relation: string, change: (edges: Edge[]) => Edge[]) =>
  patchMeta(d, path, (m) => {
    const own = m.relations[relation] ?? [];
    const base = baseFor(d, path, m);
    if (!base) return { ...m, relations: { ...m.relations, [relation]: change(own) } };
    const from = edgesToTake(d.g.entries, d.g.mm, base, relation, path);
    const [over, many] = [m.overrides?.[relation], !!d.g.mm.relations[relation]?.many];
    const said = splitOff(from, change(mergeEdges(from, own, over, many).map((x) => x.edge)), over, many);
    return { ...m, relations: { ...m.relations, [relation]: said.own }, overrides: { ...m.overrides, [relation]: said.over } };
  });

/** Links an entry to another, at a place among its links or last. What belongs to one entry is no part of another. */
export const link = async (d: Draft, path: string, relation: string, to: string, index?: number) => {
  const many = !!d.g.mm.relations[relation]?.many;
  const owner = d.g.mm.relations[relation]?.kind === 'composition' ? ownerOf(d.g.entries, d.g.mm, to) : null;
  if (owner && owner !== path) throw new Error(`${d.g.name(to)} belongs to ${d.g.name(owner)}. Take it out of there to share it.`);
  // What was hidden here is shown again, where the base has it.
  if (many && index === undefined && d.g.base(path) && d.g.entry(path)!.overrides?.[relation]?.hide?.includes(to) && d.g.given(path, relation).includes(to)) return backTo(d, path, { relation, to });
  return changeEdges(d, path, relation, (edges) => (many && index !== undefined ? placeEdge(edges, { to }, index) : withEdge(edges, many, to)));
};
export const unlink = (d: Draft, path: string, relation: string, to: string) => changeEdges(d, path, relation, (edges) => withoutEdge(edges, to));
/** Moves a link to another place among those of its relation. */
export const placeLink = (d: Draft, path: string, relation: string, to: string, index: number) =>
  changeEdges(d, path, relation, (edges) => placeEdge(edges, edges.find((e) => e.to === to) ?? { to }, index));
/** Sets a property of one link; undefined takes it out. */
export const setEdgeProp = (d: Draft, path: string, relation: string, to: string, prop: string, value: FieldValue | undefined) =>
  changeEdges(d, path, relation, (edges) =>
    edges.map((e) => {
      if (e.to !== to) return e;
      const props = { ...e.props };
      if (value === undefined || value === '' || value === false) delete props[prop];
      else props[prop] = value;
      return Object.keys(props).length ? { to, props } : { to };
    }),
  );

/** Moves a child entry to another place among its siblings. Those that stand for what the base holds have the order of the base. */
export async function placeChild(d: Draft, parent: string, path: string, index: number): Promise<void> {
  const graph = cloned(d.g.own);
  const all = d.g.entry(parent)?.children ?? [];
  const fixed = all.filter((c) => d.g.standsIn(c));
  const rest = all.filter((c) => c !== path && !fixed.includes(c));
  const at = Math.max(0, index - fixed.length);
  await reorderChildren(d.fs, d.config, graph, parent, [...fixed.filter((c) => graph.has(c)), ...rest.slice(0, at), path, ...rest.slice(at)]);
}

/** The graph, for the edits of core that change it as they go. */
function cloned(graph: ContentGraph): ContentGraph {
  return new Map([...graph].map(([k, e]) => [k, { ...e, fields: { ...e.fields }, relations: { ...e.relations }, children: [...e.children] }]));
}

export interface NewEntry {
  type: string;
  title: string;
  /** The entry it belongs to. */
  parent?: string;
  /** The entry it is linked from, at a place among its links or last. */
  from?: { path: string; relation: string; index?: number };
  /** The entry that everything but its name comes from. */
  basedOn?: string;
  /** What its folder is called after; its title, if not said. */
  folder?: string;
  /** A pattern for others: it stands on its own. */
  prototype?: boolean;
}

/** Writes a new entry, with what its type requires: values, and the only or the first entry a required link may lead to. Gives its path. */
export async function createEntry(d: Draft, at: NewEntry): Promise<string> {
  const { g } = d;
  const { mm, entries } = g;
  let base = at.basedOn ? g.entry(at.basedOn) : undefined;
  if (base && !canBase(mm, at.type, base.type)) throw new Error(`${g.name(base.path)} is a ${lower(g.label(base.type))}: only the same or a kind of it can be based on it.`);
  // It goes beside the one it is based on, where that folder can hold it.
  const beside = base && !at.from ? parentOf(base.path) : null;
  const fits = beside !== null && canContain(mm, entries.get(beside)?.type ?? null, at.type) && hasRoom(entries, mm, beside, at.type);
  const parent = at.parent ?? (at.prototype ? '' : fits ? beside : partHome(entries, mm, at.from?.path ?? '', at.type));
  if (parent && !hasRoom(entries, mm, parent, at.type)) throw new Error(`${g.name(parent)} already has its ${lower(g.label(at.type))}, and may have one only.`);
  // A site that has that page already, from its own base, has the new one based on that: else it would stand in its place.
  const there = base && entries.get(parent)?.children.find((c) => c !== base!.path && entries.get(c)!.basedOn === base!.path && g.standsIn(c));
  if (there) base = entries.get(there)!;
  for (const p of [parent, base?.path]) if (p) await makeOwn(d.fs, d.config, entries, p);
  const name = entryName(entries, parent, at.type, at.folder ?? at.title);
  const path = parent ? `${parent}/${name}` : name;
  const relations: Record<string, Edge[]> = {};
  for (const r of g.links(at.type)) {
    if (base?.relations[r.name]?.length) continue;
    const first = r.required ? g.targets(at.type, r).flatMap((t) => g.of(t, false))[0] : undefined;
    if (first) relations[r.name] = [{ to: first }];
  }
  const own = alwaysOwn(mm, at.type);
  const fields = Object.fromEntries(Object.entries(newFields(mm, at.type, at.title, name)).filter(([f]) => own.has(f) || base?.fields[f] === undefined));
  await writeEntry(d.fs, d.config, { path, type: at.type, fields, body: '', relations, ...(base ? { basedOn: base.path } : {}), ...(at.prototype ? { abstract: true } : {}) });
  if (at.from) await link(d, at.from.path, at.from.relation, path, at.from.index);
  return path;
}

/** Leaves out in an entry what its base holds, or shows it again. */
const hideHeld = (d: Draft, owner: string, held: string) => {
  const name = d.g.holding()!.name;
  return patchMeta(d, owner, (m) => {
    const over = m.overrides?.[name] ?? {};
    return { ...m, overrides: { ...m.overrides, [name]: { ...over, hide: [...(over.hide ?? []).filter((p) => p !== held), held] } } };
  });
};

/** What goes when an entry is deleted: itself, what is in its folder, and what others hold only because of these. */
export function goneWith(g: StudioGraph, path: string): Set<string> {
  const left = new Set([...g.entries.keys()].filter((p) => p === path || p.startsWith(`${path}/`)));
  for (let n = -1; n !== left.size; ) {
    n = left.size;
    for (const e of g.entries.values()) if (e.echo && (left.has(e.basedOn!) || left.has(parentOf(e.path)))) left.add(e.path);
  }
  return left;
}

/** What deleting entries takes along, and what it changes in others. */
export interface Deletion {
  /** Deleted with them: what they hold, and what others hold only because of them. */
  along: string[];
  /** Entries that link to what goes: those links go. */
  unlinked: string[];
  /** Entries based on what goes: they keep all they have now, and are based on nothing. */
  unbased: string[];
}
export function deletionOf(g: StudioGraph, paths: string[]): Deletion {
  const gone = new Set(paths.flatMap((p) => [...goneWith(g, p)]));
  const stays = (p: string) => !gone.has(p);
  return {
    along: [...gone].filter((p) => !paths.includes(p) && !g.echo(p)),
    unlinked: [...g.own.values()].filter((e) => stays(e.path) && Object.values(e.relations).some((edges) => edges.some((x) => gone.has(x.to)))).map((e) => e.path),
    unbased: [...new Set([...gone].flatMap((p) => basedOnIt(g.own, p)))].filter(stays),
  };
}

/** Deletes entries with all that goes with them; what was based on them keeps all it has, based on nothing. */
export async function deleteAll(d: Draft, paths: string[]): Promise<void> {
  for (const p of deletionOf(d.g, paths).unbased) await setBase(d, p, null);
  for (const p of paths) {
    const r = await readRepository(d.fs);
    const now: Draft = { ...d, g: new StudioGraph(r.graph, r.metamodel), views: r.views };
    if (now.g.own.has(p) || now.g.entries.has(p)) await deleteEntries(now, p);
  }
}

/** Deletes an entry with what belongs to it, and every link to them. Gives how many entries linked to it. Not one that others are based on. What its owner has from its base is hidden there. */
export async function deleteEntries(d: Draft, path: string): Promise<number> {
  const left = goneWith(d.g, path);
  const gone = (p: string) => left.has(p);
  const owner = d.g.standsIn(path);
  const held = d.g.entry(path)!.basedOn!;
  const needing = [...left].flatMap((p) => basedOnIt(d.g.own, p)).filter((p) => !gone(p));
  if (needing.length) throw new Error(`${some(needing.map((p) => d.g.name(p)))} ${needing.length === 1 ? 'is' : 'are'} based on it. Base ${needing.length === 1 ? 'it' : 'them'} on something else first, or on nothing.`);
  const names = (e: Based) => mapBased(e, (p) => (gone(p) ? null : p));
  const linked = [...d.g.own.values()].filter((e) => !gone(e.path) && (Object.values(e.relations).some((edges) => edges.some((x) => gone(x.to))) || names(e)));
  for (const e of linked) await patchMeta(d, e.path, (m) => ({ ...m, ...names(m), relations: Object.fromEntries(Object.entries(m.relations).map(([k, edges]) => [k, edges.filter((x) => !gone(x.to))])) }));
  if (d.g.own.has(path)) await d.fs.remove(entryDir(d.config, path));
  if (owner) await hideHeld(d, owner, held);
  return linked.length;
}

/** Renames an entry's folder or moves it to another, with every link and view that names it; `prototype`: what it was made in this edit. Gives its new path. */
export async function moveTo(d: Draft, path: string, parent: string, name: string, prototype?: boolean): Promise<string> {
  if (d.g.echo(path) || d.g.echo(parent)) {
    for (const p of [path, parent]) await makeOwn(d.fs, d.config, d.g.entries, p);
    const r = await readRepository(d.fs);
    return moveTo({ ...d, g: new StudioGraph(r.graph, r.metamodel), views: r.views }, path, parent, name, prototype);
  }
  const owner = d.g.standsIn(path);
  const graph = cloned(d.g.own);
  if (prototype !== undefined) graph.get(path)!.abstract = prototype;
  const moved = await moveEntry(d.fs, d.config, d.g.mm, graph, path, parent, { name });
  // The one it belonged to would have it from its base again.
  if (owner !== null && owner !== parent) await hideHeld(d, owner, d.g.entry(path)!.basedOn!);
  const now = pathsAfter(d.g.entries, path, moved.path);
  for (const v of Object.values(d.views)) {
    const text = JSON.stringify(v);
    const next = JSON.parse(text, (key, value: unknown) => ((key === 'entry' || key === 'is') && typeof value === 'string' ? now(value) : value)) as ViewDefinition;
    if (JSON.stringify(next) !== text) await writeView(d.fs, d.config, next);
  }
  return moved.path;
}

const parentOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');
const folderOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

/**
 * Takes an entry out of the folder it is in, to stand on its own. The one it
 * belonged to keeps it as a part, where the model has a relation for that
 * and unless `kept` is false. Gives its new path.
 */
export async function takeOut(d: Draft, path: string, kept = true): Promise<string> {
  const { mm, entries } = d.g;
  const { type } = entries.get(path)!;
  const owner = ownerOf(entries, mm, path);
  const home = homeOf(entries, mm, type, true);
  const now = await moveTo(d, path, home, entryName(entries, home, type, folderOf(path)));
  const from = owner === null ? null : entries.get(owner)!;
  const r = kept && from && compositionsFrom(mm, from.type).find((x) => (targetTypesOf(mm, x, from.type)?.includes(type) ?? true) && (x.many || !from.relations[x.name]?.length));
  if (owner && r) await link(d, owner, r.name, now);
  return now;
}

/** Takes an entry out of the one it belongs to, and makes it a part of another too. */
export async function share(d: Draft, path: string, to: string, relation: string): Promise<void> {
  // The other one may be in it, and is moved along.
  if (to === path || to.startsWith(`${path}/`)) throw new Error(`${d.g.name(to)} is in ${d.g.name(path)}.`);
  await link(d, to, relation, await takeOut(d, path));
}

/** The entries it is a part of by a link, each once. */
export const sharers = (g: StudioGraph, path: string): string[] => [
  ...new Set(g.incomingOf(path).filter((x) => g.mm.relations[x.relation]?.kind === 'composition').map((x) => x.from)),
];

/** Gives an entry to another as its own: it goes into its folder, and the link to it is gone. Not what others share. Gives its new path. */
export async function giveTo(d: Draft, path: string, owner: string): Promise<string> {
  const others = sharers(d.g, path).filter((p) => p !== owner);
  if (others.length) throw new Error(`${d.g.name(path)} is also a part of ${d.g.name(others[0]!)}.`);
  const now = await moveTo(d, path, owner, entryName(d.g.entries, owner, d.g.entry(path)!.type, folderOf(path)));
  // The move has the link follow it: it is taken away after that.
  await dropParts(d, owner, now);
  return now;
}
const dropParts = (d: Draft, owner: string, path: string) =>
  patchMeta(d, owner, (m) => ({ ...m, relations: Object.fromEntries(Object.entries(m.relations).map(([k, edges]) => [k, d.g.mm.relations[k]?.kind === 'composition' ? edges.filter((x) => x.to !== path) : edges])) }));

/**
 * After a change of the model: the entries whose folder no longer holds them
 * are taken out of it, and those that now live in an owner go to the one they
 * were a part of. What was misplaced before, or has no one owner, stays, and
 * the checks say so.
 */
async function settleEntries(d: Draft, after: Metamodel): Promise<void> {
  const { g } = d;
  const typeOf = (p: string) => g.entries.get(p)?.type ?? null;
  const moves: { path: string; owner: string | null; kept?: boolean }[] = [];
  for (const e of [...g.entries.values()].sort((a, b) => a.path.localeCompare(b.path))) {
    if (e.echo) continue;
    const holder = typeOf(parentOf(e.path));
    // What others share was only filed where it is: it does not become the folder's own.
    if (ownerOf(g.entries, after, e.path) && !ownerOf(g.entries, g.mm, e.path) && sharers(g, e.path).some((p) => p !== parentOf(e.path)) && canContain(after, null, e.type)) {
      moves.push({ path: e.path, owner: null, kept: false });
      continue;
    }
    if (!after.types[e.type] || (holder && !after.types[holder]) || !canContain(g.mm, holder, e.type, e.abstract) || canContain(after, holder, e.type, e.abstract)) continue;
    const wholes = sharers(g, e.path);
    const owner = wholes.length === 1 && ownsType(after, typeOf(wholes[0]!)!, e.type) ? wholes[0]! : null;
    if (owner || canContain(after, null, e.type, e.abstract)) moves.push({ path: e.path, owner });
  }
  /** Where what was moved, with what is in it, is now. */
  const now: [string, string][] = [];
  const at = (p: string) => now.reduce((x, [was, is]) => (x === was || x.startsWith(`${was}/`) ? is + x.slice(was.length) : x), p);
  for (const m of moves) {
    const r = await readRepository(d.fs);
    const then: Draft = { ...d, g: new StudioGraph(r.graph, r.metamodel), views: r.views };
    const [path, owner] = [at(m.path), m.owner && at(m.owner)];
    // One that can hold no more gets no more: the checks say what is left over.
    if (owner && !hasRoom(then.g.entries, after, owner, then.g.entry(path)!.type)) continue;
    if (!owner) now.push([path, await takeOut(then, path, m.kept)]);
    // Into itself it cannot go.
    else if (owner !== path && !owner.startsWith(`${path}/`)) now.push([path, await giveTo(then, path, owner)]);
  }
}

// ---------- an entry based on another ----------

/** One thing that comes from a base: a field ("body" is the text), or a target of a relation. */
export type Thing = { field: string } | { relation: string; to: string };

/** Takes away what an entry says of its own about a thing: that of its base shows again. */
export async function backTo(d: Draft, path: string, what: Thing): Promise<void> {
  if ('field' in what && what.field === 'body') return setBody(d, path, '');
  if ('relation' in what && what.relation === d.g.holding()?.name) {
    // What stands there in its place goes, with its file; it is called as there first, for what links to it.
    const own = d.g.own.get(path)?.children.find((c) => d.g.entry(c)!.basedOn === what.to);
    if (own) {
      const inside = (p: string) => p === own || p.startsWith(`${own}/`);
      const needing = [...d.g.own.keys()].filter(inside).flatMap((p) => basedOnIt(d.g.own, p)).filter((p) => !inside(p));
      if (needing.length) throw new Error(`${some(needing.map((p) => d.g.name(p)))} ${needing.length === 1 ? 'is' : 'are'} based on it. Base ${needing.length === 1 ? 'it' : 'them'} on something else first, or on nothing.`);
      const now = folderOf(own) === folderOf(what.to) ? own : await moveTo(d, own, path, folderOf(what.to));
      return d.fs.remove(entryDir(d.config, now));
    }
  }
  await patchMeta(d, path, (m) => backToBase(d.g.mm, { ...m, body: '' }, what));
}

/** Puts an entry in the place of a part that comes from the base. What is said on the link stays. */
export const replaceWith = (d: Draft, path: string, relation: string, old: string, now: string) =>
  patchMeta(d, path, (m) => {
    const props = d.g.edge(path, relation, old)?.props;
    const edge: Edge = props ? { to: now, props } : { to: now };
    if (!d.g.mm.relations[relation]?.many) return { ...m, relations: { ...m.relations, [relation]: [edge] }, overrides: { ...m.overrides, [relation]: {} } };
    const over = m.overrides?.[relation] ?? {};
    return {
      ...m,
      relations: { ...m.relations, [relation]: [...(m.relations[relation] ?? []).filter((x) => x.to !== now), edge] },
      overrides: { ...m.overrides, [relation]: { ...over, replace: { ...over.replace, [old]: now } } },
    };
  });

/**
 * Lets a part that comes from the base be changed for this entry alone: in
 * its place stands a new entry based on that part, which holds only what
 * will differ. Gives its path.
 */
export async function onlyHere(d: Draft, path: string, relation: string, part: string): Promise<string> {
  const { g } = d;
  const title = g.name(part);
  const made = await createEntry(d, { type: g.entry(part)!.type, title, folder: `${g.name(path)} ${title}`, parent: partHome(g.entries, g.mm, path, g.entry(part)!.type), basedOn: part });
  await replaceWith(d, path, relation, part, made);
  return made;
}

/** Bases an entry on another: what both say alike is said by the base from then on. Null: on nothing, and it keeps all that it has. */
export async function setBase(d: Draft, path: string, base: string | null): Promise<void> {
  const { g } = d;
  const e = g.entry(path)!;
  if (base === null) {
    await patchMeta(d, path, (m) => ({ ...m, fields: e.fields, relations: e.relations, basedOn: undefined, overrides: undefined }));
    const owner = g.standsIn(path);
    if (owner) await hideHeld(d, owner, e.basedOn!);
    return void (await d.fs.writeText(joinPath(entryDir(d.config, path), INDEX_FILE), e.body));
  }
  await makeOwn(d.fs, d.config, g.entries, base);
  if (!bases(g, path).includes(base)) throw new Error(`${g.name(path)} cannot be based on ${g.name(base)}.`);
  const b = g.entry(base)!;
  const own = alwaysOwn(g.mm, e.type);
  await patchMeta(d, path, (m) => ({
    ...m,
    basedOn: base,
    overrides: undefined,
    fields: Object.fromEntries(Object.entries(m.fields).filter(([f, v]) => own.has(f) || json(v) !== json(b.fields[f]))),
    relations: Object.fromEntries(Object.entries(m.relations).map(([r, edges]) => [r, edges.filter((x) => !(b.relations[r] ?? []).some((y) => json(x) === json(y)))])),
  }));
  const text = g.laid.get(path)!.body;
  if (text.trim() && text.trim() === b.body.trim()) await d.fs.writeText(joinPath(entryDir(d.config, path), INDEX_FILE), '');
}
/** The entries one can be based on: of its type or of one that its type extends, and none that is based on it. */
export function bases(g: StudioGraph, path: string): string[] {
  const e = g.entry(path);
  if (!e) return [];
  const no = new Set([path, ...g.basedOn(path, true)]);
  return g.all().filter((p) => !no.has(p) && canBase(g.mm, e.type, g.entry(p)!.type));
}

/**
 * Makes an entry a prototype, or an ordinary one again. A prototype stands
 * on its own: it is taken out of the one it belonged to. One that lives only
 * in an owner goes into `owner` when it is a prototype no more. Gives its path.
 */
export async function setPrototype(d: Draft, path: string, on: boolean, owner?: string): Promise<string> {
  const { mm, entries } = d.g;
  const { type } = entries.get(path)!;
  const was = ownerOf(entries, mm, path);
  if (!on && !was && !owner && livesInOwner(mm, type)) throw new Error(`Say what ${d.g.name(path)} belongs to: a ${lower(d.g.label(type))} lives only in one.`);
  if (!on && owner && !hasRoom(entries, mm, owner, type)) throw new Error(`${d.g.name(owner)} already has its ${lower(d.g.label(type))}, and may have one only.`);
  await patchMeta(d, path, (m) => ({ ...m, abstract: on }));
  const to = on ? (was === null ? null : '') : (owner ?? null);
  return to === null ? path : moveTo(d, path, to, entryName(entries, to, type, folderOf(path)), on);
}

const lockOf = (path: string, what: Thing) => ('field' in what ? { fields: { [what.field]: path }, relations: {} } : { fields: {}, relations: { [what.relation]: { [what.to]: path } } });
/** Whether an entry locks a thing itself for those based on it. */
export function locks(g: StudioGraph, path: string, what: Thing): boolean {
  const l = g.entry(path)?.locked;
  return !!('field' in what ? l?.fields?.includes(what.field) : l?.relations?.[what.relation]?.includes(what.to));
}
/** The entries based on one, at any depth, that say something of their own about a thing of it. */
export const differing = (g: StudioGraph, path: string, what: Thing): string[] => g.basedOn(path, true).filter((p) => breaches(g.mm, g.laid.get(p)!, lockOf(path, what)).length);

/** Locks a thing for the entries based on this one, or opens it. `back`: those that differ get that of the base again, as the person decided. */
export async function setLock(d: Draft, path: string, what: Thing, on: boolean, back = false): Promise<void> {
  const others = on ? differing(d.g, path, what) : [];
  if (others.length && !back) throw new Error(`${some(others.map((p) => d.g.name(p)))} ${others.length === 1 ? 'has its' : 'have their'} own.`);
  for (const p of others) await backTo(d, p, what);
  await patchMeta(d, path, (m) => {
    const l = m.locked ?? {};
    const turned = (list: string[] = [], x: string) => [...list.filter((y) => y !== x), ...(on ? [x] : [])];
    return { ...m, locked: 'field' in what ? { ...l, fields: turned(l.fields, what.field) } : { ...l, relations: { ...l.relations, [what.relation]: turned(l.relations?.[what.relation], what.to) } } };
  });
}

// ---------- the model ----------

const json = (v: unknown) => JSON.stringify(v);

/** The errors a change of the metamodel would bring in: it is not written then. */
export function newErrors(config: FoligraphConfig, before: Metamodel, after: Metamodel): Finding[] {
  const check = (mm: Metamodel) =>
    validateMetamodel(
      Object.values(mm.types).map((t) => ({ file: `${config.typesDir}/${t.name}.json`, data: t as unknown })),
      mm,
      Object.values(mm.relations).map((r) => ({ file: `${relationsDirOf(config)}/${r.name}.json`, data: r as unknown })),
    ).filter((f) => f.severity === 'error');
  const known = new Set(check(before).map((f) => f.code + f.message));
  return check(after).filter((f) => !known.has(f.code + f.message));
}

/** Writes the types and relation types that changed, and moves the entries along. */
export async function writeModel(d: Draft, next: Metamodel, migrations: { op: MigrationOp; affected: string[] }[] = []): Promise<void> {
  const before = cleanMetamodel(d.g.mm);
  const after = cleanMetamodel(next);
  for (const [name, t] of Object.entries(after.types)) if (json(t) !== json(before.types[name])) await writeContentType(d.fs, d.config, t);
  for (const name of Object.keys(before.types)) if (!after.types[name]) await deleteContentType(d.fs, d.config, name);
  for (const [name, r] of Object.entries(after.relations)) if (json(r) !== json(before.relations[name])) await writeRelationType(d.fs, d.config, r);
  for (const name of Object.keys(before.relations)) if (!after.relations[name]) await deleteRelationType(d.fs, d.config, name);
  const graph = cloned(d.g.own);
  for (const m of migrations) await writeMigration(d.fs, d.config, m.op, graph, m.affected);
  await splitEdges(d, before, after);
  for (const v of Object.values(d.views)) {
    const fitted = fitView(alsoFollows(v, (name) => splitsOf(before, after, name)), after);
    if (json(fitted) !== json(v)) await saveView(d, fitted);
  }
  await settleEntries(d, after);
}

/** The links that a part of their relation, now one of its own, took with it. */
async function splitEdges(d: Draft, before: Metamodel, after: Metamodel): Promise<void> {
  for (const e of d.g.own.values()) {
    const goes = (relation: string, to: string) => splitInto(before, after, relation, e.type, d.g.entries.get(to)?.type ?? '');
    const named = [...Object.entries(e.relations).flatMap(([r, edges]) => edges.map((x) => [r, x.to] as const)), ...Object.entries(e.overrides ?? {}).flatMap(([r, o]) => [...(o.hide ?? []), ...Object.keys(o.replace ?? {})].map((t) => [r, t] as const)), ...Object.entries(e.locked?.relations ?? {}).flatMap(([r, list]) => list.map((t) => [r, t] as const))];
    if (!named.some(([r, t]) => goes(r, t))) continue;
    await patchMeta(d, e.path, (m) => {
      const at = (r: string, t: string) => goes(r, t) ?? r;
      const relations: Record<string, Edge[]> = {};
      for (const [r, edges] of Object.entries(m.relations)) for (const x of edges) (relations[at(r, x.to)] ??= []).push(x);
      const overrides: Record<string, Override> = {};
      for (const [r, o] of Object.entries(m.overrides ?? {})) {
        for (const t of o.hide ?? []) ((overrides[at(r, t)] ??= {}).hide ??= []).push(t);
        for (const [t, own] of Object.entries(o.replace ?? {})) ((overrides[at(r, t)] ??= {}).replace ??= {})[t] = own;
        // What it stood after may be of the other relation now: it stands at the end then.
        for (const [own, t] of Object.entries(o.after ?? {})) if (!t || at(r, t) === at(r, own)) ((overrides[at(r, own)] ??= {}).after ??= {})[own] = t;
      }
      const locked: Record<string, string[]> = {};
      for (const [r, list] of Object.entries(m.locked?.relations ?? {})) for (const t of list) (locked[at(r, t)] ??= []).push(t);
      return { ...m, relations, overrides, locked: { ...m.locked, relations: locked } };
    });
  }
}

/** A view that follows a relation follows what was split off it too, so that it sends what it sent. */
export function alsoFollows(view: ViewDefinition, splits: (relation: string) => string[]): ViewDefinition {
  const steps = (list: ViewStep[]): ViewStep[] =>
    list.flatMap((s) => {
      const step = s.follow ? { ...s, follow: steps(s.follow) } : s;
      return [step, ...splits(s.relation).map((relation) => ({ ...step, relation }))];
    });
  const names = (list: string[]) => list.flatMap((n) => [n, ...splits(n)]);
  return {
    ...view,
    ...(view.follow ? { follow: steps(view.follow) } : {}),
    ...(view.relations ? { relations: names(view.relations) } : {}),
    ...(view.variants ? { variants: Object.fromEntries(Object.entries(view.variants).map(([n, v]) => [n, v.relations ? { ...v, relations: names(v.relations) } : v])) } : {}),
  };
}

/**
 * A view after a field or a kind of link is gone: it no longer names it
 * among what it sends and follows. A rule on it stays, and the checks
 * report it: without the rule the view would let more through.
 */
export function fitView(view: ViewDefinition, mm: Metamodel): ViewDefinition {
  const fields = new Set(Object.values(mm.types).flatMap((t) => t.fields.map((f) => f.name)));
  const sent = <T extends { fields?: string[] }>(x: T): T => {
    const left = x.fields?.filter((f) => fields.has(f));
    // An empty list would send every field.
    return left?.length && left.length < x.fields!.length ? { ...x, fields: left } : x;
  };
  const steps = (list: ViewStep[]): ViewStep[] =>
    list.filter((s) => followed(mm, s.relation)).map((s) => sent({ ...s, ...(s.follow ? { follow: steps(s.follow) } : {}) }));
  return sent({
    ...view,
    ...(view.follow ? { follow: steps(view.follow) } : {}),
    ...(view.variants ? { variants: Object.fromEntries(Object.entries(view.variants).map(([n, v]) => [n, sent(v)])) } : {}),
  });
}

// ---------- views ----------

export async function saveView(d: Draft, view: ViewDefinition): Promise<void> {
  const { $schema, name, title, description, ...rest } = view as ViewDefinition & { $schema?: string };
  await writeView(d.fs, d.config, { ...($schema ? { $schema } : {}), name, ...(title ? { title } : {}), ...(description ? { description } : {}), ...rest } as ViewDefinition);
}
export const removeView = (d: Draft, name: string) => deleteView(d.fs, d.config, name);
