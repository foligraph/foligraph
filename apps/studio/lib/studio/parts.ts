/**
 * What entries are made of: their parts by composition relations (a part may
 * be in several wholes) and, where the metamodel composes by folders, their
 * child entries. Where a part is used, what may be added, and where a new
 * part is filed. Pure.
 */
import {
  childTypesOf,
  compositionsFrom,
  containmentOf,
  isA,
  type ContentGraph,
  type Metamodel,
} from '@foligraph/core';
import { files, homeOf } from './create';

/** Where an entry is drawn: in `path`, by a composition relation, or as its child entry (null). */
export interface Within {
  path: string;
  relation: string | null;
}

export interface Part {
  path: string;
  relation: string | null;
}

/** Whether the metamodel says by relations, not by folders, what things are made of. */
export const composes = (mm: Metamodel): boolean => Object.values(mm.relations).some((r) => r.kind === 'composition');

/** The parts of an entry in order: by its lists of parts, then its child entries. What it is shown in (a composition with one target, a page's layout) is not among them. */
export function partsOf(graph: ContentGraph, mm: Metamodel, path: string): Part[] {
  const e = graph.get(path);
  if (!e) return [];
  const parts = compositionsFrom(mm, e.type)
    .filter((r) => r.many)
    .flatMap((r) => (e.relations[r.name] ?? []).filter((x) => graph.has(x.to)).map((x) => ({ path: x.to, relation: r.name as string | null })));
  return [...parts, ...e.children.filter((c) => graph.has(c)).map((c) => ({ path: c, relation: null }))];
}

/** The entries `path` is a part of, by path, with the relation; a layout's pages too. */
export function wholesOf(graph: ContentGraph, mm: Metamodel, path: string): { path: string; relation: string }[] {
  const names = Object.values(mm.relations).filter((r) => r.kind === 'composition').map((r) => r.name);
  const out: { path: string; relation: string }[] = [];
  for (const e of graph.values()) for (const n of names) if (e.relations?.[n]?.some((x) => x.to === path)) out.push({ path: e.path, relation: n });
  return out.sort((a, b) => a.path.localeCompare(b.path));
}

/** A type that only files entries: it is said to hold any type, and is no part of anything. As long as the model says nothing of what holds what, none does. */
export function isFiling(mm: Metamodel, type: string): boolean {
  return composes(mm) && !!containmentOf(mm) && childTypesOf(mm, type) === undefined;
}

/** The folder a new part of `whole` is filed in: beside its parts of the same type, else where entries of the type are. */
export function partHome(graph: ContentGraph, mm: Metamodel, whole: string, type: string): string {
  for (const p of partsOf(graph, mm, whole)) {
    if (p.relation === null || graph.get(p.path)!.type !== type || !p.path.includes('/')) continue;
    const folder = p.path.slice(0, p.path.lastIndexOf('/'));
    if (files(mm, graph.get(folder)?.type ?? null, type)) return folder;
  }
  return homeOf(graph, mm, type);
}

/**
 * How the content is built, from the widest whole to the smallest part, as
 * the composition relations say: Site, Page, Layout, Section, Widget. Empty
 * for a metamodel that composes by folders.
 */
export function hierarchyOf(mm: Metamodel): { type: string; nests: boolean }[] {
  const next = new Map<string, Set<string>>();
  for (const r of Object.values(mm.relations)) {
    if (r.kind !== 'composition') continue;
    for (const pair of r.allow) for (const f of pair.from) for (const t of pair.to) if (mm.types[f] && mm.types[t]) next.set(f, (next.get(f) ?? new Set()).add(t));
  }
  let best: string[] = [];
  const walk = (way: string[]) => {
    if (way.length > best.length) best = way;
    for (const t of next.get(way.at(-1)!) ?? []) if (!way.some((w) => isA(mm, t, w))) walk([...way, t]);
  };
  for (const t of next.keys()) walk([t]);
  return best.map((type) => ({ type, nests: [...(next.get(type) ?? [])].some((t) => t === type) }));
}

/** Is `part` a part of `whole`, at any depth? Such a whole cannot be put into it. */
export function isWithin(graph: ContentGraph, mm: Metamodel, whole: string, part: string, seen = new Set<string>()): boolean {
  if (seen.has(whole)) return false;
  seen.add(whole);
  return partsOf(graph, mm, whole).some((p) => p.path === part || isWithin(graph, mm, p.path, part, seen));
}
