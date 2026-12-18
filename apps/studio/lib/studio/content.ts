/**
 * Content helpers: an entry's text and picture, a free name for a new entry,
 * edges added and removed, and the first values of a new entry. Pure.
 */
import { fieldsOf, type ContentEntry, type ContentGraph, type Edge, type FieldValue, type Metamodel } from '@foligraph/core';

const oneLine = (s: string, max = 48) => {
  const t = s.replace(/[#*_`>\[\]-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return t.length > max ? t.slice(0, max - 1) + '…' : t;
};

/** The first words of an entry's body, as plain text; "" without one. */
export const bodyText = (entry: ContentEntry): string => oneLine(entry.body.replace(/^#.*$/gm, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1'), 160);

const PICTURE = /\.(svg|png|jpe?g|webp|avif|gif)$/;

/** The key of an entry's picture: its first asset field that holds an image; null without one. */
export function pictureOf(metamodel: Metamodel, entry: ContentEntry): string | null {
  for (const f of fieldsOf(metamodel, entry.type)) {
    if (f.type !== 'asset') continue;
    const v = entry.fields[f.name];
    for (const key of Array.isArray(v) ? v : [v]) if (typeof key === 'string' && PICTURE.test(key)) return key;
  }
  return null;
}

/** "2027-04-01T10:00:00Z" as "1 Apr 2027"; a text that is no date stays as it is. */
export function shortDate(v: string): string {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(d);
}

/** A free folder name for a new entry of `type` under `parent`: "card", "card-2"... */
export function newEntryName(graph: ContentGraph, parent: string, type: string): string {
  const base = type.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '') || 'entry';
  const taken = (n: string) => graph.has(parent ? `${parent}/${n}` : n);
  if (!taken(base)) return base;
  let i = 2;
  while (taken(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}

/** The edges of a relation set to `target` (one), or with `target` added (many). */
export function withEdge(edges: Edge[] | undefined, many: boolean, target: string): Edge[] {
  const list = edges ?? [];
  if (!many) return [list.find((e) => e.to === target) ?? { to: target }];
  return list.some((e) => e.to === target) ? list : [...list, { to: target }];
}

/** Edges with `edge` placed at `index`, taken from where it was in them. */
export function placeEdge(edges: Edge[] | undefined, edge: Edge, index: number): Edge[] {
  const rest = (edges ?? []).filter((e) => e.to !== edge.to);
  const at = Math.max(0, Math.min(index, rest.length));
  return [...rest.slice(0, at), edge, ...rest.slice(at)];
}

/** The edges of a relation without the one to `target`. */
export function withoutEdge(edges: Edge[] | undefined, target: string): Edge[] {
  return (edges ?? []).filter((e) => e.to !== target);
}

/**
 * Values for the required fields of a new entry that have an obvious one: a
 * select its first option, a number 0, a date today. What only a person can
 * say (a text, a key to another system, a file) stays empty, and is reported
 * until it is given.
 */
export function defaultFields(mm: Metamodel, name: string, now = new Date()): Record<string, FieldValue> {
  const out: Record<string, FieldValue> = {};
  for (const f of mm.types[name] ? fieldsOf(mm, name) : []) {
    if (!f.required) continue;
    let v: FieldValue | undefined;
    if (f.type === 'select') v = f.options?.[0];
    else if (f.type === 'number') v = 0;
    else if (f.type === 'boolean') v = false;
    else if (f.type === 'date') v = now.toISOString().slice(0, 10);
    else if (f.type === 'datetime') v = now.toISOString();
    if (v === undefined) continue;
    out[f.name] = f.many ? ([v] as FieldValue) : v;
  }
  return out;
}
