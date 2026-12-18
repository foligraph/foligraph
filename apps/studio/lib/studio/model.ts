/**
 * The metamodel as a graph that is edited: types extending types, relation
 * types joining them, fields. Pure functions from a metamodel to the next
 * one; the Studio writes what they return.
 */
import { ancestorsOf, arrangeOf, expandEnd, fieldsOf, fieldWithRole, isA, relationStartsAt, subtypesOf, type Arrange, type ContentType, type Field, type FieldRole, type FieldType, type Metamodel, type RelationPair, type RelationType } from '@foligraph/core';
import { human, titled, keyOf } from './words';

export type Mm = Metamodel;
type Types = Record<string, ContentType>;
type Relations = Record<string, RelationType>;

/** Whether a pair end list names a type: by name (its own or of a type it extends), by its group, or "*". */
function endsInclude(types: Types, ends: string[], name: string): boolean {
  const g = types[name]?.group;
  return ends.some((e) => e === '*' || isA({ types, relations: {} }, name, e) || (g !== undefined && e === `@${g}`));
}

/** The ends (types, "@groups", "*") a relation lets an entry of `type` point at, as the pairs say them. */
export function targetEnds(mm: Mm, relation: RelationType, type: string): string[] {
  const out: string[] = [];
  for (const p of relation.allow) if (endsInclude(mm.types, p.from, type)) for (const t of p.to) if (!out.includes(t)) out.push(t);
  return out;
}

/** A relation name not yet taken by a relation type or an inverse; `to`: the type that tells it from the one that has the name. */
export function relationName(mm: Mm, words: string, to = ''): string {
  const taken = new Set(['children', ...Object.keys(mm.relations), ...Object.values(mm.relations).flatMap((r) => (r.inverse ? [r.inverse] : []))]);
  const short = keyOf(words) || 'related';
  const base = taken.has(short) ? short + to : short;
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base}${n}`;
  return name;
}

const withRelation = (mm: Mm, r: RelationType): Mm => ({ ...mm, relations: { ...mm.relations, [r.name]: r } });
const withType = (mm: Mm, t: ContentType): Mm => ({ ...mm, types: { ...mm.types, [t.name]: t } });

/** Lets entries of `source` point at entries of `to` by a relation type that is there. */
export function allowTarget(mm: Mm, relation: string, source: string, to: string): Mm {
  const r = mm.relations[relation];
  if (!r || targetEnds(mm, r, source).includes(to)) return mm;
  // A pair that says how many says it of its own targets only.
  const i = r.allow.findIndex((p) => p.from.length === 1 && p.from[0] === source && p.many === undefined && !p.required);
  const allow: RelationPair[] = i >= 0 ? r.allow.map((p, j) => (j === i ? { ...p, to: [...p.to, to] } : p)) : [...r.allow, { from: [source], to: [to] }];
  return withRelation(mm, { ...r, allow });
}

/** No longer lets entries of `source` point at `to`; pairs shared with other types keep those. A relation type left without pairs goes. */
export function forbidTarget(mm: Mm, relation: string, source: string, to: string): Mm {
  const r = mm.relations[relation];
  if (!r) return mm;
  const allow = pairsWithout(r, source, to);
  return allow.length ? withRelation(mm, { ...r, allow }) : removeRelation(mm, relation);
}
function pairsWithout(r: RelationType, source: string, to: string): RelationPair[] {
  const allow: RelationPair[] = [];
  for (const p of r.allow) {
    if (!p.from.includes(source) || !p.to.includes(to)) {
      allow.push(p);
      continue;
    }
    const rest = p.to.filter((x) => x !== to);
    if (p.from.length > 1) allow.push({ ...p, from: p.from.filter((x) => x !== source) });
    if (rest.length) allow.push({ ...p, from: [source], to: rest });
  }
  return allow;
}

/** How many targets a source has: more than one or not, at least one or not. */
export interface Count {
  many: boolean;
  required: boolean;
}
/** As it is written on a line of the graph, and on a class diagram: "0..1", "1", "0..*", "1..*". */
export const countSign = ({ many, required }: Count): string => (many ? (required ? '1..*' : '0..*') : required ? '1' : '0..1');

const joins = (p: RelationPair, from: string, to: string) => p.from.includes(from) && p.to.includes(to);
/** How many entries of `to` one of `from` may have by a relation. */
export function countOf(mm: Mm, relation: string, from: string, to: string): Count {
  const r = mm.relations[relation];
  if (r?.kind !== 'containment') return { many: !!r?.many, required: !!r?.required };
  const pair = r.allow.find((p) => joins(p, from, to));
  return { many: pair?.many !== false, required: !!pair?.required };
}

/** Whether another number for this pair makes it a relation of its own: a relation counts all its targets together. Not where the targets of others go into those of this one, which they name by its name. */
export function splitsOff(mm: Mm, relation: string, from: string, to: string): boolean {
  const r = mm.relations[relation];
  if (!r || r.kind === 'containment' || !pairsWithout(r, from, to).length) return false;
  return !Object.values(mm.relations).some((x) => x.into === relation);
}

/**
 * Says how many entries of `to` one of `from` may have. The containment, of
 * which a model has one, says it for each pair. Another relation says it for
 * all its targets: where it joins more than these two, they get one of their
 * own that reads the same. Gives the name of the relation that joins them now.
 */
export function setCount(mm: Mm, relation: string, from: string, to: string, count: Count): { mm: Mm; name: string } {
  const r = mm.relations[relation];
  const now = countOf(mm, relation, from, to);
  if (!r || !r.allow.some((p) => joins(p, from, to)) || (now.many === count.many && now.required === count.required)) return { mm, name: relation };
  if (r.kind === 'containment') {
    const left = withRelation(mm, { ...r, allow: pairsWithout(r, from, to) });
    if (count.many && !count.required) return { mm: allowTarget(left, relation, from, to), name: relation };
    const pair: RelationPair = { from: [from], to: [to], ...(count.many ? {} : { many: false }), ...(count.required ? { required: true } : {}) };
    return { mm: changeRelation(left, relation, { allow: [...left.relations[relation]!.allow, pair] }), name: relation };
  }
  if (!splitsOff(mm, relation, from, to)) return { mm: changeRelation(mm, relation, count), name: relation };
  const { name: _was, allow: _all, inverse, ...rest } = r;
  const label = r.label || human(r.name);
  const made = addRelation(forbidTarget(mm, relation, from, to), from, to, label, { ...rest, label, ...count });
  return { mm: inverse ? changeRelation(made.mm, made.name, { inverse: relationName(made.mm, r.inverseLabel || human(inverse), from) }) : made.mm, name: made.name };
}

/**
 * The relation that an edge is of after a change of the model, where its own
 * one does not lead to that type any more: the new one that reads the same
 * and does. Null: it stays as it is, and the checks say what is wrong.
 */
export function splitInto(before: Mm, after: Mm, relation: string, from: string, to: string): string | null {
  const [was, is] = [before.relations[relation], after.relations[relation]];
  const leads = (mm: Mm, r: RelationType) => endsInclude(mm.types, targetEnds(mm, r, from), to);
  if (!was || !is || !leads(before, was) || leads(after, is)) return null;
  return splitsOf(before, after, relation).find((n) => leads(after, after.relations[n]!)) ?? null;
}
/** The new relations of a changed model that were a part of this one: they read the same, and join what it did. */
export function splitsOf(before: Mm, after: Mm, relation: string): string[] {
  const [was, is] = [before.relations[relation], after.relations[relation]];
  if (!was || !is) return [];
  return Object.values(after.relations)
    .filter((r) => !before.relations[r.name] && r.kind === was.kind && (r.label || human(r.name)) === (was.label || human(was.name)))
    .filter((r) => r.allow.every((p) => p.from.every((a) => p.to.every((b) => was.allow.some((q) => joins(q, a, b)) && !is.allow.some((q) => joins(q, a, b))))))
    .map((r) => r.name);
}

/** A new relation type from `source` to `to`, named in the words of the person who made it. */
export function addRelation(mm: Mm, source: string, to: string, words: string, more: Partial<RelationType> = {}): { mm: Mm; name: string } {
  const name = relationName(mm, words, to);
  return { mm: withRelation(mm, { name, label: titled(words) || human(name), allow: [{ from: [source], to: [to] }], ...more }), name };
}

/** How one thing is tied to another, as it is said from both ends. */
export interface Verb {
  label: string;
  inverseLabel?: string;
  many?: boolean;
  kind?: 'composition';
}
/** What joins a type to its parts, which others may have too. */
export const CONTAINS: Verb = { label: 'Contains', inverseLabel: 'Part of', many: true, kind: 'composition' };
/** What joins a type to another that it only leads to, until the person says it in their own words. */
export const LINKS: Verb = { label: 'Links to', inverseLabel: 'Linked from', many: true };

/**
 * Ties a type to another by a verb, and says how many there may be. A verb
 * the type has already is said of the other type too, where both lead to any
 * number: a relation counts all its targets together, so one that is counted
 * has only its own.
 */
export function relate(mm: Mm, source: string, to: string, verb: Verb, count: Count = { many: !!verb.many, required: false }): { mm: Mm; name: string } {
  const same = Object.values(mm.relations).filter((r) => (r.label || human(r.name)).toLowerCase() === verb.label.trim().toLowerCase() && targetEnds(mm, r, source).length > 0);
  // Of two it has by that name (its parts, its own), the one most like what was drawn.
  const open = count.many && !count.required ? [...same.filter((r) => r.kind === verb.kind), ...same].find((r) => r.many && !r.required) : undefined;
  const had = same.find((r) => targetEnds(mm, r, source).includes(to)) ?? open;
  return had ? { mm: allowTarget(mm, had.name, source, to), name: had.name } : sayRelation(mm, source, to, { ...verb, ...count });
}
/** A new relation by a verb, with its name from the other end. */
function sayRelation(mm: Mm, source: string, to: string, { label, inverseLabel, ...more }: Verb & Count): { mm: Mm; name: string } {
  const made = addRelation(mm, source, to, label, more);
  return inverseLabel ? { mm: changeRelation(made.mm, made.name, { inverseLabel, inverse: relationName(made.mm, inverseLabel, source) }), name: made.name } : made;
}

/** Lets entries of `source` hold entries of `to` as their own; makes the containment when there is none. It reads "Holds", so that it is told from "Contains", whose targets may be parts of several. */
export function allowChild(mm: Mm, source: string, to: string): { mm: Mm; name: string } {
  const c = Object.values(mm.relations).find((r) => r.kind === 'containment');
  if (c) return { mm: allowTarget(mm, c.name, source, to), name: c.name };
  const name = relationName(mm, 'holds');
  return { mm: withRelation(mm, { name, label: 'Holds', kind: 'containment', many: true, allow: [{ from: [source], to: [to] }] }), name };
}

/** What another type is to the one at hand, read from that other one: its own, a part of it that others may have too, linked from it, or a kind of it. */
export type Role = 'own' | 'part' | 'link' | 'kind';
export const ROLES: readonly Role[] = ['own', 'part', 'link', 'kind'];

/** How many, and how a link is called, where it is said. */
export interface Said {
  count?: Count;
  words?: string;
}
const ANY: Count = { many: true, required: false };

/**
 * Makes `other` that to `type`. The same metamodel where it is so already,
 * however many there may be, or cannot be. A link that is not called anything
 * yet is a relation of its own: a name it is given later is its name alone.
 */
export function giveRole(mm: Mm, type: string, other: string, role: Role, { count = ANY, words = '' }: Said = {}): Mm {
  if (role === 'kind') return mm.types[other]?.extends === type ? mm : extendType(mm, other, type);
  if (role === 'own') {
    const made = allowChild(mm, type, other);
    return made.mm === mm ? mm : setCount(made.mm, made.name, type, other, count).mm;
  }
  if (role === 'part') return relate(mm, type, other, CONTAINS, count).mm;
  const label = titled(words);
  if (label && label !== LINKS.label) return relate(mm, type, other, { label, many: true }, count).mm;
  const had = Object.values(mm.relations).some((r) => r.label === LINKS.label && targetEnds(mm, r, type).includes(other));
  return had ? mm : sayRelation(mm, type, other, { ...LINKS, ...count }).mm;
}

export function changeRelation(mm: Mm, name: string, change: Partial<RelationType>): Mm {
  const r = mm.relations[name];
  return r ? withRelation(mm, { ...r, ...change }) : mm;
}
/** The relations that could name what the targets of `relation` go into: those with one target that start wherever it does. */
export function placesFor(mm: Mm, relation: RelationType): RelationType[] {
  const from = relation.allow.flatMap((p) => expandEnd(mm, p.from) ?? []);
  return Object.values(mm.relations).filter((r) => r.name !== relation.name && !r.many && !r.condition && r.kind !== 'containment' && from.length > 0 && from.every((t) => relationStartsAt(mm, r, t)));
}
export function removeRelation(mm: Mm, name: string): Mm {
  const { [name]: _gone, ...relations } = mm.relations;
  // What went into its target stands in the source itself again.
  for (const r of Object.values(relations)) if (r.into === name) relations[r.name] = { ...r, into: undefined };
  return { ...mm, relations };
}

export function changeType(mm: Mm, name: string, change: Partial<ContentType>): Mm {
  const t = mm.types[name];
  return t ? withType(mm, { ...t, ...change }) : mm;
}

/** Says how the parts of a type stand; nothing is written where the types it extends, or nobody, say the same. */
export function setArrange(mm: Mm, name: string, arrange: Arrange): Mm {
  const silent = changeType(mm, name, { arrange: undefined });
  return arrangeOf(silent, name) === arrange ? silent : changeType(mm, name, { arrange });
}

/**
 * Makes a type extend another, or none. A type cannot extend itself, however
 * far up: the metamodel stays as it is. What it and its kinds have in common
 * with the new base they get from it; a field of the same name that keeps
 * something else stays, for the checks to refuse. A type of its own again
 * keeps the field that names its entries.
 */
export function extendType(mm: Mm, name: string, base: string | null): Mm {
  if (base && (base === name || ancestorsOf(mm, base).includes(name))) return mm;
  const t = mm.types[name];
  if (!t) return mm;
  const { extends: _was, ...rest } = t;
  const title = fieldWithRole(mm, name, 'title');
  if (!base) {
    const named = !title || rest.fields.some((f) => f.name === title.name);
    return withType(mm, named ? rest : { ...rest, fields: [title, ...rest.fields] });
  }
  const given = fieldsOf(mm, base);
  const same = (a: Field, b: Field) => a.name === b.name && a.type === b.type && !!a.many === !!b.many && JSON.stringify(a.options) === JSON.stringify(b.options);
  const own = (fields: Field[]) =>
    fields
      .filter((f) => !given.some((x) => same(f, x)))
      .map((f) => {
        // One field has a role: that of the base.
        if (!f.role || !given.some((x) => x.role === f.role)) return f;
        const { role: _role, ...plain } = f;
        return plain;
      });
  const kinds = subtypesOf(mm, name).reduce((to, k) => withType(to, { ...to.types[k]!, fields: own(to.types[k]!.fields) }), mm);
  return withType(kinds, { ...rest, fields: own(rest.fields), extends: base });
}

/** Takes a type out of the metamodel: types that extended it extend its parent, and no relation names it. */
export function removeType(mm: Mm, name: string): Mm {
  const { [name]: _gone, ...types } = reparentTypes(mm.types, name, null);
  const left: Mm = { types, relations: retypeRelations(mm.relations, name, null) };
  // A relation that led only from it or to it goes with it.
  return Object.values(left.relations).reduce((to, r) => (r.allow.length ? to : removeRelation(to, r.name)), left);
}

/** Adds a field named in words. Gives its key. */
export function addField(mm: Mm, type: string, words: string, kind: FieldType): { mm: Mm; name: string } {
  const t = mm.types[type]!;
  const taken = new Set(['body', ...[type, ...ancestorsOf(mm, type)].flatMap((x) => mm.types[x]?.fields.map((f) => f.name) ?? [])]);
  const base = keyOf(words) || 'field';
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base}${n}`;
  const field: Field = { name, label: titled(words) || human(name), type: kind, ...(kind === 'select' ? { options: ['first', 'second'] } : {}) };
  return { mm: changeType(mm, type, { fields: [...t.fields, field] }), name };
}
export const changeField = (mm: Mm, type: string, name: string, change: Partial<Field>): Mm =>
  changeType(mm, type, { fields: (mm.types[type]?.fields ?? []).map((f) => (f.name === name ? { ...f, ...change } : f)) });
/** Gives a field a role, taken from the field of the type that had it; null: none. */
export const setRole = (mm: Mm, type: string, name: string, role: FieldRole | null): Mm =>
  changeType(mm, type, { fields: (mm.types[type]?.fields ?? []).map((f) => (f.name === name ? { ...f, role: role ?? undefined } : role && f.role === role ? { ...f, role: undefined } : f)) });
export const removeField = (mm: Mm, type: string, name: string): Mm => changeType(mm, type, { fields: (mm.types[type]?.fields ?? []).filter((f) => f.name !== name) });

/** The relation types with a type renamed or removed from their pairs (pairs left empty go). */
function retypeRelations(relations: Relations, from: string, to: string | null): Relations {
  const swap = (ends: string[]) => ends.flatMap((e) => (e === from ? (to ? [to] : []) : [e]));
  return Object.fromEntries(
    Object.entries(relations).map(([k, r]) => [k, { ...r, allow: r.allow.map((p) => ({ ...p, from: swap(p.from), to: swap(p.to) })).filter((p) => p.from.length && p.to.length) }]),
  );
}

/** The content types with a type renamed or removed as a parent; the types that extended a removed one extend its parent. */
function reparentTypes(types: Types, from: string, to: string | null): Types {
  const next = to ?? types[from]?.extends;
  return Object.fromEntries(
    Object.entries(types).map(([k, t]) => {
      if (t.extends !== from) return [k, t];
      const { extends: _was, ...rest } = t;
      return [k, next && next !== k ? { ...rest, extends: next } : rest];
    }),
  );
}

function cleanField(f: Field): Field {
  const o: Field = { ...f };
  if (!o.label) delete o.label;
  if (!o.description) delete o.description;
  if (!o.required) delete o.required;
  if (!o.many) delete o.many;
  if (!o.condition) delete o.condition;
  if (!o.role || o.type !== 'text' || o.many) delete o.role; // only one text can name an entry
  if (o.type !== 'select' || !o.options?.length) delete o.options;
  if (o.type !== 'reference' || !o.to?.length) delete o.to; // old format: kept until "foligraph migrate relations"
  if (o.type !== 'text' || !o.maxLength) delete o.maxLength;
  return o;
}

function cleanType(t: ContentType): ContentType {
  const o: ContentType = { ...t, fields: t.fields.map(cleanField) };
  if (!o.label) delete o.label;
  if (!o.description) delete o.description;
  if (!o.group) delete o.group;
  if (!o.extends) delete o.extends;
  if (!o.abstract) delete o.abstract;
  if (!o.arrange) delete o.arrange;
  if (!o.slot) delete o.slot;
  if (o.children === undefined) delete o.children;
  return o;
}

function cleanRelation(r: RelationType): RelationType {
  // Only the containment says how many for each pair.
  const held = r.kind === 'containment';
  const o: RelationType = { ...r, allow: r.allow.map((p) => ({ from: [...p.from], to: [...p.to], ...(held && p.many === false ? { many: false } : {}), ...(held && p.required ? { required: true } : {}) })) };
  if (!o.label) delete o.label;
  if (!o.description) delete o.description;
  if (!o.kind) delete o.kind;
  if (!o.many && o.kind !== 'containment') delete o.many;
  if (!o.required || o.kind === 'containment') delete o.required;
  if (!o.inverse) delete o.inverse;
  if (!o.inverseLabel) delete o.inverseLabel;
  if (!o.condition || o.kind === 'containment') delete o.condition;
  if (!o.into || o.kind !== 'composition') delete o.into;
  if (o.props) o.props = o.props.map(cleanField);
  if (!o.props?.length || o.kind === 'containment') delete o.props;
  return o;
}

/** Without what says nothing (empty labels, switches that are off), as it is written to files. */
export const cleanMetamodel = (mm: Mm): Mm => ({
  types: Object.fromEntries(Object.entries(mm.types).map(([k, t]) => [k, cleanType(t)])),
  relations: Object.fromEntries(Object.entries(mm.relations).map(([k, r]) => [k, cleanRelation(r)])),
});
