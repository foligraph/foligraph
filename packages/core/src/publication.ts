/**
 * Builds a Publication: every view's variants, Fragments and View Manifest
 * as content-addressed objects, and the prefix's "current" pointer.
 *
 * Layout under a prefix of the static server (main, or preview/<change>):
 *   current.json                    the pointer: active Publication + view index
 *   objects/<sha256>.json           variants, fragments, manifests (immutable)
 *   publications/<id>.json          the pointer of each Publication (history)
 *   publications/<id>.deps.json     entries each view read (incremental builds)
 *
 * Objects are named by the hash of their content, so an unchanged variant or
 * fragment is the same object in every Publication and is uploaded once.
 */
import { basedOnIt, deliveredGraph, effectiveGraph } from './based.js';
import {
  depthFragments,
  fieldsFragment,
  resolveView,
  structureOf,
  subtreeFragments,
  variantNames,
  variantOptions,
  withoutChildren,
} from './resolve.js';
import { parentPath } from './fs.js';
import { followed, stepsOfView } from './steps.js';
import type { Repository } from './repository.js';
import { isA } from './types.js';
import type { FragmentInfo, PublicationPointer, ViewDefinition, ViewManifest, ViewStep } from './types.js';

export const POINTER_FILE = 'current.json';
/**
 * The format of the Publications this core writes: the layout above, the pointer, the View Manifest
 * and the fragments, as @foligraph/sdk reads them. Adding a field keeps it; a change a reader of this
 * format would misread raises it, and the publisher writes the new format only once a released SDK
 * reads both (ADR "Additive changes, format version in the Publication").
 */
export const PUBLICATION_FORMAT = 1;
export const OBJECTS_DIR = 'objects';
export const PUBLICATIONS_DIR = 'publications';

export async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Objects to upload: key -> JSON text. */
export type ObjectSet = Map<string, string>;

async function putObject(objects: ObjectSet, value: unknown): Promise<string> {
  const text = JSON.stringify(value);
  const key = `${OBJECTS_DIR}/${await sha256Hex(text)}.json`;
  objects.set(key, text);
  return key;
}

export interface BuiltView {
  name: string;
  manifestKey: string;
  manifest: ViewManifest;
  deps: string[];
}

/** Builds one view into objects: its variants, fragments and manifest. */
export async function buildView(
  view: ViewDefinition,
  repo: Pick<Repository, 'graph' | 'metamodel'>,
  objects: ObjectSet,
): Promise<BuiltView> {
  const deps = new Set<string>();
  const variants: Record<string, string> = {};
  let full: ReturnType<typeof resolveView> | undefined;
  const graph = deliveredGraph(repo.graph, repo.metamodel);
  for (const name of variantNames(view)) {
    const r = resolveView(view, graph, repo.metamodel, variantOptions(view, name));
    for (const d of r.deps) deps.add(d);
    if (name === 'full') full = r;
    variants[name] = await putObject(objects, r.document);
  }
  const doc = full!.document;
  const fragments: FragmentInfo[] = [];
  for (const strategy of view.fragments ?? []) {
    if (strategy.by === 'subtree') {
      for (const f of subtreeFragments(doc)) {
        fragments.push({ id: `subtree:${f.at}`, kind: 'subtree', at: f.at, object: await putObject(objects, f.node) });
      }
    } else if (strategy.by === 'depth') {
      for (const f of depthFragments(doc)) {
        fragments.push({ id: `depth:${f.level}`, kind: 'depth', at: f.level, object: await putObject(objects, f) });
      }
    } else {
      if (!fragments.some((f) => f.kind === 'structure')) {
        fragments.push({ id: 'structure', kind: 'structure', at: '', object: await putObject(objects, structureOf(doc)) });
      }
      for (const [group, names] of Object.entries(strategy.groups)) {
        fragments.push({
          id: `fields:${group}`,
          kind: 'fields',
          at: group,
          object: await putObject(objects, fieldsFragment(doc, group, names)),
        });
      }
    }
  }
  const manifest: ViewManifest = {
    view: view.name,
    shape: Array.isArray(doc) ? 'collection' : 'entry',
    variants,
    fragments,
  };
  if (!Array.isArray(doc)) manifest.root = withoutChildren(doc);
  const manifestKey = await putObject(objects, manifest);
  return { name: view.name, manifestKey, manifest, deps: [...deps].sort() };
}

export interface PreviousPublication {
  pointer: PublicationPointer;
  /** View name -> entry paths it read. */
  deps: Record<string, string[]>;
}

export interface Changes {
  /** Content entry paths whose folder changed (added, edited, removed). */
  entries: string[];
  /**
   * The entries among them that were added. A new entry changes its parent's
   * children; an edited one does not. Omitted = treat every changed entry as
   * possibly new (safe, but rebuilds views that only list the parent).
   */
  added?: string[];
  /** View definitions that changed (by name). */
  views: string[];
  /** The metamodel changed: every view is rebuilt. */
  metamodel: boolean;
}

/**
 * The views a change affects: views whose definition changed, views that
 * read a changed entry, views whose read entries gained or lost a child,
 * and collection views of the changed entries' types.
 */
export function affectedViews(repo: Pick<Repository, 'views' | 'graph' | 'metamodel'>, previous: PreviousPublication, changes: Changes): Set<string> {
  const affected = new Set<string>();
  const graph = effectiveGraph(repo.graph, repo.metamodel);
  /** The relation types a view follows backwards (by their inverse name), at any step. */
  const inversesOf = (view: ViewDefinition): Set<string> => {
    const out = new Set<string>();
    const walk = (steps: ViewStep[]) => {
      for (const step of steps) {
        const f = followed(repo.metamodel, step.relation);
        if (f?.kind === 'inverse') out.add(f.relation.name);
        if (step.follow) walk(step.follow);
      }
    };
    walk(stepsOfView(view, repo.metamodel));
    return out;
  };
  const echoes = [...graph.values()].filter((e) => e.echo).map((e) => e.path);
  const within = (p: string, all: string[]) => all.some((x) => p.startsWith(`${x}/`));
  /** What changes with it: it, those that take from it, and what they hold only because their bases do. */
  const along = new Map(
    changes.entries.map((p) => {
      const all = [p, ...basedOnIt(graph, p, true)];
      return [p, [...new Set([...all, ...echoes.filter((e) => within(e, all))])]];
    }),
  );
  for (const view of Object.values(repo.views)) {
    const prevDeps = previous.deps[view.name];
    if (changes.metamodel || changes.views.includes(view.name) || !prevDeps || !previous.pointer.views[view.name]) {
      affected.add(view.name);
      continue;
    }
    const deps = new Set(prevDeps);
    /** What the view read that has no file: held because of a base then, and perhaps no more. */
    const unfiled = prevDeps.filter((p) => !repo.graph.has(p));
    const added = changes.added ? new Set(changes.added) : undefined;
    const hit = changes.entries.some((p) => {
      if (deps.has(p)) return true; // the view read it (edited or removed)
      if ((!added || added.has(p)) && deps.has(parentPath(p))) return true; // a new child of an entry the view read
      if (unfiled.some((d) => within(d, along.get(p)!))) return true;
      // It may now stand in place of what it is based on, where links led to that.
      if (along.get(p)!.some((x) => graph.get(x)?.basedOn && deps.has(graph.get(x)!.basedOn!))) return true;
      // An edge to an entry the view read: an inverse relation it follows may list it (only one it follows).
      const inverses = inversesOf(view);
      if (
        inverses.size &&
        along.get(p)!.some((x) => Object.entries(graph.get(x)?.relations ?? {}).some(([type, edges]) => inverses.has(type) && edges.some((e) => deps.has(e.to))))
      ) {
        return true;
      }
      const { root } = view;
      return 'type' in root && along.get(p)!.some((x) => graph.has(x) && isA(repo.metamodel, graph.get(x)!.type, root.type));
    });
    if (hit) affected.add(view.name);
  }
  return affected;
}

export interface PublicationPlan {
  pointer: PublicationPointer;
  deps: Record<string, string[]>;
  objects: ObjectSet;
  /** Views rebuilt; the others were taken over from the previous Publication. */
  rebuilt: string[];
}

/**
 * Plans the Publication of one commit. With a previous Publication and the
 * changes since its commit, only the affected views are rebuilt.
 */
export async function planPublication(
  repo: Pick<Repository, 'views' | 'graph' | 'metamodel'>,
  meta: { branch: string; commit: string; createdAt?: string },
  incremental?: { previous: PreviousPublication; changes: Changes },
): Promise<PublicationPlan> {
  const objects: ObjectSet = new Map();
  const pointer: PublicationPointer = {
    format: PUBLICATION_FORMAT,
    publication: meta.commit,
    branch: meta.branch,
    commit: meta.commit,
    createdAt: meta.createdAt ?? new Date().toISOString(),
    views: {},
  };
  const deps: Record<string, string[]> = {};
  const toBuild = incremental
    ? affectedViews(repo, incremental.previous, incremental.changes)
    : new Set(Object.keys(repo.views));
  const rebuilt: string[] = [];
  const delivered = { ...repo, graph: deliveredGraph(repo.graph, repo.metamodel) };
  for (const view of Object.values(repo.views).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!toBuild.has(view.name) && incremental) {
      pointer.views[view.name] = incremental.previous.pointer.views[view.name]!;
      deps[view.name] = incremental.previous.deps[view.name]!;
      continue;
    }
    const built = await buildView(view, delivered, objects);
    pointer.views[view.name] = { manifest: built.manifestKey, variants: built.manifest.variants };
    deps[view.name] = built.deps;
    rebuilt.push(view.name);
  }
  return { pointer, deps, objects, rebuilt };
}

/** The static-server prefix of a branch: "main" for main, "preview/<change>" for a change branch. */
export function prefixForBranch(branch: string, mainBranch = 'main', branchPrefix = 'change/'): string {
  if (branch === mainBranch) return 'main';
  const change = branch.startsWith(branchPrefix) ? branch.slice(branchPrefix.length) : branch;
  return `preview/${change.replace(/[^a-zA-Z0-9._-]/g, '-')}`;
}
