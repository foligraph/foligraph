/**
 * New nodes of the graph: the name and the folder of a new entry, its first
 * values, and a new content type. Pure.
 */
import { ancestorsOf, canContain, containmentOf, fieldsOf, fieldWithRole, isA, ownsType, targetTypesOf, type ContentGraph, type ContentType, type FieldValue, type Metamodel } from '@foligraph/core';
import { defaultFields, newEntryName } from './content';
import { titled } from './words';

/** A folder name for a title: "Złota Jesień!" → "zlota-jesien". */
export function slugOf(title: string): string {
  return title
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
}

/** A folder name for a new entry not yet taken under `parent`. */
export function entryName(graph: ContentGraph, parent: string, type: string, title: string): string {
  const base = slugOf(title);
  if (!base) return newEntryName(graph, parent, type);
  const taken = (n: string) => graph.has(parent ? `${parent}/${n}` : n);
  if (!taken(base)) return base;
  let i = 2;
  while (taken(`${base}-${i}`)) i++;
  return `${base}-${i}`;
}

/** Whether entries of a type may be parts of several others: a composition leads to it. */
export const isShared = (mm: Metamodel, type: string): boolean =>
  Object.values(mm.relations).some((r) => r.kind === 'composition' && Object.keys(mm.types).some((t) => targetTypesOf(mm, r, t)?.includes(type) ?? true));

/** Whether a folder is a place for what is kept on its own: it may hold it, and it does not become its owner. */
export const files = (mm: Metamodel, holder: string | null, type: string): boolean => canContain(mm, holder, type) && !(holder && ownsType(mm, holder, type));

/**
 * The folder a new entry of `type` goes into: the one holding most entries of
 * it, else most of its nearest family (another widget), else the first that
 * may hold it ("" = the root). `alone`: what may be shared is in no folder
 * of an entry that would own it, and go with it.
 */
export function homeOf(graph: ContentGraph, mm: Metamodel, type: string, alone = isShared(mm, type)): string {
  const may = alone ? files : canContain;
  const own = heldIn(graph, mm, type, may, (t) => t === type);
  if (own !== null) return own;
  for (const family of ancestorsOf(mm, type)) {
    // The folder all of the family is in, else the one with most of it.
    const folders = [...graph.values()].filter((e) => isA(mm, e.type, family)).map((e) => e.path.split('/').slice(0, -1));
    const shared = folders.reduce<string[] | null>((a, b) => (a ? a.slice(0, a.findIndex((x, i) => x !== b[i]) < 0 ? a.length : a.findIndex((x, i) => x !== b[i])) : b), null)?.join('/') ?? '';
    if (shared.includes('/') && may(mm, graph.get(shared)?.type ?? null, type)) return shared;
    const home = heldIn(graph, mm, type, may, (t) => isA(mm, t, family));
    if (home !== null) return home;
  }
  // As long as the model says nothing of folders, an entry is not put into another one: the first relation that does would find it in a wrong place.
  if (!containmentOf(mm) && !Object.values(mm.types).some((t) => t.children)) return '';
  const depth = (p: string) => p.split('/').length;
  const able = [...graph.values()].filter((e) => may(mm, e.type, type)).sort((a, b) => depth(a.path) - depth(b.path) || a.path.localeCompare(b.path));
  return able[0]?.path ?? '';
}

/** The folder with most entries of the types `like` chooses that may hold `type`; null: there is none. */
function heldIn(graph: ContentGraph, mm: Metamodel, type: string, may: typeof files, like: (type: string) => boolean): string | null {
  const held = new Map<string, number>();
  let roots = 0;
  for (const e of graph.values()) {
    // A prototype stands on its own, whatever it is a pattern for.
    if (!like(e.type) || e.abstract) continue;
    if (!e.path.includes('/')) {
      roots++;
      continue;
    }
    const parent = e.path.slice(0, e.path.lastIndexOf('/'));
    held.set(parent, (held.get(parent) ?? 0) + 1);
  }
  const best = [...held].filter(([p]) => may(mm, graph.get(p)?.type ?? null, type)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return best ? best[0] : roots ? '' : null;
}

/** The values of a new entry: its title and its slug, where the metamodel says which fields these are, and the required ones that have an obvious first value. */
export function newFields(mm: Metamodel, type: string, title: string, name: string): Record<string, FieldValue> {
  const fields = defaultFields(mm, type);
  const t = title.trim();
  const [named, slug] = [fieldWithRole(mm, type, 'title'), fieldWithRole(mm, type, 'slug')];
  if (t && named) fields[named.name] = t;
  if (slug) fields[slug.name] = name;
  return fields;
}

/** A content type's name from words: "Game theme" → "GameTheme"; a taken one gets a number. "" when nothing is left of the words. */
export function typeName(mm: Metamodel, words: string): string {
  const plain = words.replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFD').replace(/[̀-ͯ]/g, '');
  const base = plain
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('')
    .replace(/^[0-9]+/, '');
  if (!base || !mm.types[base]) return base;
  let i = 2;
  while (mm.types[`${base}${i}`]) i++;
  return `${base}${i}`;
}

/** The metamodel with a new content type in a group (a field that names its entries). */
export function addType(mm: Metamodel, words: string, group: string | undefined): { mm: Metamodel; name: string } | null {
  const name = typeName(mm, words);
  if (!name) return null;
  const type: ContentType = { name, label: titled(words), fields: [{ name: 'title', type: 'text', required: true, role: 'title' }] };
  if (group) type.group = group;
  return { mm: { ...mm, types: { ...mm.types, [name]: type } }, name };
}

/** A new type that extends `base`, in its group: a new kind of widget fits wherever a widget does. */
export function addSubtype(mm: Metamodel, base: string, words: string): { mm: Metamodel; name: string } | null {
  const made = addType(mm, words, mm.types[base]?.group);
  if (!made) return null;
  const type = made.mm.types[made.name]!;
  // What names the entries of its base names its own too.
  const named = !!fieldWithRole(mm, base, 'title') || fieldsOf(mm, base).some((f) => type.fields.some((own) => own.name === f.name));
  return { name: made.name, mm: { ...made.mm, types: { ...made.mm.types, [made.name]: { ...type, extends: base, fields: named ? [] : type.fields } } } };
}
