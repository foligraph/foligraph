/**
 * What there is to see of a thing with nothing in it: the pictures of what
 * it points at, else their names, else its own words. Read from the graph,
 * so that it holds for any metamodel. Pure.
 */
import { bodyText } from './content';
import { refOf, type StudioGraph } from './graph';
import { kidsOf } from './place';
import { human } from './words';

export interface Item {
  id: string;
  name: string;
  picture: string | null;
}
export interface Life {
  /** What it points at, where any of them has a picture. */
  items: Item[];
  /** Else names or values. */
  words: string[];
}

const seen = new WeakMap<StudioGraph, Map<string, Life>>();

export function lifeOf(g: StudioGraph, id: string): Life {
  let known = seen.get(g);
  if (!known) seen.set(g, (known = new Map()));
  let life = known.get(id);
  if (!life) known.set(id, (life = read(g, id)));
  return life;
}

function read(g: StudioGraph, id: string): Life {
  const ref = refOf(id);
  if (ref.kind === 'type') return { items: [], words: g.fields(ref.name).map((f) => g.fieldLabel(f)) };
  const e = ref.kind === 'entry' ? g.entry(id) : undefined;
  if (!e) return { items: [], words: [] };
  /** What points at it and has a picture: the games of a category. */
  const shown = (p: string) => g.groups(p).filter((x) => x.way === 'in').flatMap((x) => x.ids).filter((q) => q !== id && g.entries.has(q) && g.look(q).picture);
  let ids = [...new Set(g.groups(id).filter((x) => x.way === 'out' && !x.part).flatMap((x) => x.ids))].filter((p) => g.entries.has(p));
  // One thing without a picture stands for what it holds, or for what belongs to it.
  if (ids.length === 1 && !g.look(ids[0]!).picture) {
    const [only] = ids as [string];
    const held = kidsOf(g, only);
    const tied = shown(only);
    ids = held.length ? held : tied.length ? tied : ids;
  }
  const used = new Set<string>();
  const items = ids
    .map((q) => {
      const own = g.look(q).picture;
      const from = own ? undefined : shown(q).find((y) => !used.has(y));
      if (from) used.add(from);
      return { id: q, name: g.name(q), picture: own ?? (from ? g.look(from).picture : null), own: !!own };
    })
    .sort((a, b) => Number(b.own) - Number(a.own))
    .map(({ own: _own, ...x }) => x);
  if (items.some((x) => x.picture)) return { items, words: [] };
  if (items.length) return { items: [], words: items.map((x) => x.name) };
  const title = g.titleField(e.type);
  const words = g.fields(e.type).flatMap((f) => {
    const v = e.fields[f.name];
    if (f.name === title || f.condition || f.many || v === undefined || v === null || v === '') return [];
    if (f.type === 'number') return [`${g.fieldLabel(f)}: ${String(v)}`];
    if (f.type === 'select') return [human(String(v))];
    return f.type === 'text' ? [String(v)] : [];
  });
  return { items: [], words };
}

/** On a page a box with nothing in it is as high as what it says: its picture, its first words, or what it points at. */
export function leafHeight(g: StudioGraph, id: string, w: number): number {
  if (g.look(id).picture) return 48 + Math.round(Math.max(76, Math.min(132, w / 1.6)));
  const e = refOf(id).kind === 'entry' ? g.entry(id) : undefined;
  const text = e && w >= 110 ? bodyText(e) : '';
  if (text) return 62 + 19 * Math.max(1, Math.min(3, Math.ceil((text.length * 7) / Math.min(w - 24, 560))));
  const { items, words } = lifeOf(g, id);
  if (items.length) return 148;
  if (!words.length) return 50;
  return w < 300 && words.join('').length * 7 + words.length * 24 > w ? 112 : 84;
}
