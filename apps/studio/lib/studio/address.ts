/**
 * What the Studio shows, as an address: content or its model, the one
 * document in the middle, the way it is seen (and a second one beside it),
 * and what is chosen in it. Links, reloads and the browser's back button all
 * come to the same place. Pure.
 */
import type { Finding } from '@foligraph/core';
import { refOf, typeNode, type Level } from './graph';

export type Lens = 'nest' | 'graph' | 'gallery' | 'table';
export const LENSES: Record<Level, Lens[]> = { content: ['nest', 'graph', 'gallery', 'table'], model: ['graph', 'nest', 'table'] };
/** Content is first seen as it is nested, the model as the graph it is built on. */
export const FIRST: Record<Level, Lens> = { content: 'nest', model: 'graph' };

export interface Address {
  level: Level;
  /** A view's name, or in the model a group of types. */
  view: string | null;
  /** Content: everything is the document, not one entry. */
  all: boolean;
  /** A change is the document: what differs in it from the published version it began from, at this level. */
  change: string | null;
  /** In a change: also what did not change. */
  full: boolean;
  /** The way to the document, itself the last one; in a view, a group or everything, the boxes gone into. */
  path: string[];
  lens: Lens;
  /** The same seen a second way, side by side. */
  beside: Lens | null;
  /** What is chosen, and shown in the details; null: the document itself. */
  on: string | null;
}

export const START: Address = { level: 'content', view: null, all: false, change: null, full: false, path: [], lens: 'nest', beside: null, on: null };

/** How the person sees things: one way, or two side by side. It is theirs, not a document's; the model has one of its own. */
export type Mode = Pick<Address, 'lens' | 'beside'>;
export type Modes = Partial<Record<Level, Mode>>;

export function parseAddress(params: URLSearchParams): Address {
  const see = params.get('see');
  const level: Level = see === 'model' ? 'model' : 'content';
  const lens = (key: string) => LENSES[level].find((l) => l === params.get(key)) ?? null;
  // A group is around types and around what there is of them.
  const fits = (id: string) => refOf(id).kind === 'group' || (refOf(id).kind === 'type') === (level === 'model');
  const on = params.get('on');
  const change = params.get('change') || null;
  return {
    level,
    view: change ? null : params.get('view') || null,
    all: !change && see === 'all',
    change,
    full: !!change && params.get('with') === 'all',
    path: params.getAll('at').filter(fits),
    lens: lens('as') ?? FIRST[level],
    beside: lens('and'),
    on: on && fits(on) ? on : null,
  };
}

export function hrefOf(a: Partial<Address>): string {
  const x = { ...START, lens: FIRST[a.level ?? START.level], ...a };
  const q = new URLSearchParams();
  if (x.change) q.set('change', x.change);
  if (x.level === 'model') q.set('see', 'model');
  else if (x.all && !x.view && !x.change) q.set('see', 'all');
  if (x.change && x.full) q.set('with', 'all');
  if (x.view && !x.change) q.set('view', x.view);
  for (const id of x.path) q.append('at', id);
  if (x.lens !== FIRST[x.level]) q.set('as', x.lens);
  if (x.beside) q.set('and', x.beside);
  if (x.on) q.set('on', x.on);
  const s = q.toString().replace(/%2F/g, '/').replace(/%3A/g, ':');
  return s ? `/?${s}` : '/';
}

/** One entry, or one type; the workspace adds the document it is in when it has read the content. */
export const entryHref = (path: string) => hrefOf({ on: path });
export const changeHref = (name: string) => hrefOf({ change: name });
export const typeHref = (name: string) => hrefOf({ level: 'model', on: typeNode(name) });

/** Where a finding is put right; null: it is about a file only. */
export function findingHref(f: Finding, typesDir = 'model/types'): string | null {
  if (f.view) return hrefOf({ view: f.view });
  if (f.entry) return entryHref(f.entry);
  if (f.file?.startsWith(`${typesDir}/`)) return typeHref(f.file.slice(typesDir.length + 1).replace(/\.json$/, ''));
  if (f.code.startsWith('metamodel.')) return hrefOf({ level: 'model' });
  return null;
}
