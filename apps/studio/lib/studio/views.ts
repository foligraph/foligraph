/**
 * A view as the Studio edits it: a start, the steps followed from there and
 * the rules of each. What a rule or a step may be is read from the entries
 * at hand, with how many each choice keeps, so nobody has to know the
 * metamodel to make one. Pure.
 */
import { containmentOf, fieldsOf, followed, isA, isStepView, linksOf, stepsOfView, walkView, type Links, type Rule, type StepWalk, type ViewDefinition, type ViewStep, type ViewWalk } from '@foligraph/core';
import { shortDate } from './content';
import type { StudioGraph } from './graph';
import { human, lower, plural } from './words';

/** Where a step is: [] the start, [0, 1] the second step after the first. */
export type StepAt = number[];

export const viewTitle = (v: ViewDefinition): string => v.title || human(v.name);

/** A view in steps. One in the older format reads as the steps that do the same, and is written so at its first edit. */
export function asSteps(view: ViewDefinition, g: StudioGraph): ViewDefinition {
  if (isStepView(view)) return view;
  const { relations: _r, depth: _d, referenceDepth: _rd, referenceChildren: _rc, variants, ...rest } = view;
  const follow = stepsOfView(view, g.mm);
  const steps = new Set<string>();
  const collect = (list: ViewStep[]) => list.forEach((s) => (steps.add(s.relation), collect(s.follow ?? [])));
  collect(follow);
  const containment = containmentOf(g.mm)?.name;
  const kept = variants && Object.fromEntries(
    Object.entries(variants).map(([name, v]) => [
      name,
      {
        ...(v.fields ? { fields: v.fields } : {}),
        ...(v.relations ? { relations: v.relations.map((r) => (r === 'children' && containment ? containment : r)).filter((r) => steps.has(r)) } : {}),
      },
    ]),
  );
  return { ...rest, follow, ...(kept ? { variants: kept } : {}) };
}

/** One step, or the start, of a view: what both have. */
export interface StepPart {
  where?: Rule[];
  fields?: string[];
  follow?: ViewStep[];
}

export function partAt(view: ViewDefinition, at: StepAt): StepPart & { relation?: string; deep?: true } {
  let part: StepPart & { relation?: string; deep?: true } = view;
  for (const i of at) part = part.follow?.[i] ?? {};
  return part;
}

/** The view with one step changed; null takes the step out, with all that follows it. */
export function withPart(view: ViewDefinition, at: StepAt, change: (part: StepPart) => StepPart | null): ViewDefinition {
  const go = <T extends StepPart>(part: T, rest: StepAt): T | null => {
    if (!rest.length) return change(part) as T | null;
    const [i, ...more] = rest as [number, ...number[]];
    const follow = (part.follow ?? []).flatMap((s, j) => {
      if (j !== i) return [s];
      const next = go(s, more);
      return next ? [next] : [];
    });
    const { follow: _old, ...others } = part;
    return { ...others, ...(follow.length || part === (view as StepPart) ? { follow } : {}) } as T;
  };
  return go(view, at) ?? view;
}

const tidy = <T extends StepPart>(part: T): T => {
  const out = { ...part };
  if (!out.where?.length) delete out.where;
  if (!out.fields) delete out.fields;
  return out;
};

export const addRule = (view: ViewDefinition, at: StepAt, rule: Rule) => withPart(view, at, (p) => ({ ...p, where: [...(p.where ?? []), rule] }));
export const removeRule = (view: ViewDefinition, at: StepAt, i: number) => withPart(view, at, (p) => tidy({ ...p, where: p.where?.filter((_, j) => j !== i) }));
export const turnRule = (view: ViewDefinition, at: StepAt, i: number) =>
  withPart(view, at, (p) => ({
    ...p,
    where: p.where?.map((r, j) => {
      if (j !== i) return r;
      const { not, ...rest } = r;
      return not ? rest : { ...rest, not: true };
    }),
  }));
export const addStep = (view: ViewDefinition, at: StepAt, step: ViewStep) => withPart(view, at, (p) => ({ ...p, follow: [...(p.follow ?? []), step] }));
export const removeStep = (view: ViewDefinition, at: StepAt) => withPart(view, at, () => null);
export const setFields = (view: ViewDefinition, at: StepAt, fields: string[] | undefined) => withPart(view, at, (p) => tidy({ ...p, fields }));

export function walkOf(view: ViewDefinition, g: StudioGraph, links?: Links): ViewWalk {
  return walkView(asSteps(view, g), g.delivered, g.mm, links ?? linksOf(g.delivered, g.mm));
}

export function stepWalk(walk: ViewWalk, at: StepAt): StepWalk {
  return at.reduce((s, i) => s.follow[i] ?? { reached: [], kept: [], follow: [] }, walk.start);
}

const uniq = <T>(list: T[]): T[] => [...new Set(list)];
const typesOf = (g: StudioGraph, ids: string[]) => uniq(ids.map((p) => g.entry(p)!.type));

/** A step's relation in words: "Parts, all the way down", "Used in". */
export function stepLabel(g: StudioGraph, step: Pick<ViewStep, 'relation' | 'deep'>): string {
  const f = followed(g.mm, step.relation);
  const name = !f ? step.relation : f.kind === 'children' ? (g.holding() ? g.relationLabel(g.holding()!) : 'Contains') : f.kind === 'forward' ? g.relationLabel(f.relation) : g.backName(f.relation);
  return step.deep ? `${name}, all the way down` : name;
}

/** What entries of a step are, for its card: "Slots", "Sections and widgets". */
export function kindOf(g: StudioGraph, ids: string[]): { label: string; type: string | null } {
  const types = typesOf(g, ids);
  if (!types.length) return { label: 'Nothing yet', type: null };
  if (types.length === 1) return { label: plural(g.label(types[0]!)), type: types[0]! };
  const roots = uniq(types.map((t) => g.rootOf(t)));
  const by = roots.map((r) => ({ r, n: ids.filter((p) => g.rootOf(g.entry(p)!.type) === r).length })).sort((a, b) => b.n - a.n);
  const names = by.map((x) => plural(g.label(x.r)));
  return { label: names.length > 2 ? `${names[0]} and others` : names.map((n, i) => (i ? lower(n) : n)).join(' and '), type: by[0]!.r };
}

/** One thing a rule may look at, with how many of the entries have it. */
export interface RuleChoice {
  on: Pick<Rule, 'type' | 'field' | 'relation'>;
  label: string;
  sub: string;
  has: number;
}

/** What the entries of a step can be kept by: only what some of them really have. */
export function ruleChoices(g: StudioGraph, links: Links, ids: string[]): RuleChoice[] {
  const out: RuleChoice[] = [];
  const types = typesOf(g, ids);
  if (types.length > 1) out.push({ on: { type: '' }, label: 'Type', sub: `${types.length} kinds`, has: ids.length });
  const led = (name: string) => {
    const found = ids.filter((p) => links.from(p, name).some((e) => g.entries.has(e.to)));
    const first = found.length ? links.from(found[0]!, name).find((e) => g.entries.has(e.to))!.to : null;
    return { has: found.length, kind: first ? lower(plural(g.label(g.rootOf(g.entry(first)!.type)))) : '' };
  };
  for (const r of Object.values(g.mm.relations)) {
    if (r.kind === 'containment') continue;
    const x = led(r.name);
    if (x.has) out.push({ on: { relation: r.name }, label: g.relationLabel(r), sub: x.kind, has: x.has });
  }
  const fields = new Map(types.flatMap((t) => fieldsOf(g.mm, t)).filter((f) => f.type !== 'asset' && f.type !== 'json').map((f) => [f.name, f]));
  for (const f of fields.values()) {
    const has = ids.filter((p) => links.passes(p, { field: f.name })).length;
    if (has) out.push({ on: { field: f.name }, label: g.fieldLabel(f), sub: 'field', has });
  }
  const body = ids.filter((p) => links.passes(p, { field: 'body' })).length;
  if (body) out.push({ on: { field: 'body' }, label: 'Text', sub: 'what it says', has: body });
  for (const r of Object.values(g.mm.relations)) {
    if (r.kind === 'containment' || !r.inverse) continue;
    const x = led(r.inverse);
    if (x.has) out.push({ on: { relation: r.inverse }, label: g.backName(r), sub: x.kind, has: x.has });
  }
  return out;
}

/** The values the entries have for what a rule looks at, the most common first, with how many each keeps. */
export function ruleValues(g: StudioGraph, links: Links, ids: string[], on: RuleChoice['on']): { rule: Rule; label: string; keeps: number; entry?: string }[] {
  if (on.type !== undefined) {
    const types = typesOf(g, ids);
    const all = uniq([...types, ...types.map((t) => g.rootOf(t))]);
    return all.map((t) => ({ rule: { type: t }, label: g.label(t), keeps: ids.filter((p) => isA(g.mm, g.entry(p)!.type, t)).length })).sort((a, b) => b.keeps - a.keeps);
  }
  const counts = new Map<string | number | boolean, number>();
  for (const p of ids) {
    const values = on.relation ? links.from(p, on.relation).map((e) => e.to) : on.field === 'body' ? [] : [g.entry(p)!.fields[on.field!]].flat();
    for (const v of uniq(values)) if ((typeof v === 'string' && v && v.length <= 80) || typeof v === 'number' || typeof v === 'boolean') counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .map(([v, keeps]) => ({ rule: { ...on, is: v }, label: valueLabel(g, on, v), keeps, ...(on.relation && g.entries.has(String(v)) ? { entry: String(v) } : {}) }));
}

function valueLabel(g: StudioGraph, on: RuleChoice['on'], v: unknown): string {
  if (on.relation) return g.entries.has(String(v)) ? g.name(String(v)) : String(v);
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'string' && /^\d{4}-\d\d-\d\d/.test(v)) return shortDate(v);
  const options = Object.values(g.mm.types).some((t) => t.fields.some((f) => f.name === on.field && f.type === 'select'));
  return options ? human(String(v)) : String(v);
}

/** A rule as it is read out: what, how, and which value. */
export function ruleWords(g: StudioGraph, rule: Rule, ids: string[]): { what: string; how: string; value: string } {
  if (rule.type !== undefined) return { what: 'Type', how: rule.not ? 'is not' : 'is', value: g.mm.types[rule.type] ? g.label(rule.type) : rule.type };
  let what: string;
  if (rule.relation !== undefined) what = stepLabel(g, { relation: rule.relation });
  else {
    const f = typesOf(g, ids).flatMap((t) => fieldsOf(g.mm, t)).find((x) => x.name === rule.field);
    what = rule.field === 'body' ? 'Text' : f ? g.fieldLabel(f) : human(rule.field ?? '');
  }
  if (rule.is !== undefined) return { what, how: rule.not ? 'is not' : 'is', value: valueLabel(g, rule, rule.is) };
  if (rule.contains !== undefined) return { what, how: rule.not ? 'does not contain' : 'contains', value: rule.contains };
  return { what, how: rule.not ? 'is not' : 'is', value: 'filled in' };
}

/** A step that could be followed from the entries at hand, and what it reaches. */
export interface StepChoice {
  step: ViewStep;
  label: string;
  reaches: number;
  like: string[];
}

export function stepChoices(g: StudioGraph, links: Links, ids: string[], taken: ViewStep[]): StepChoice[] {
  const out: StepChoice[] = [];
  const reach = (name: string, deep: boolean) => {
    const seen = new Set<string>();
    const queue = [...ids];
    for (let i = 0; i < queue.length; i++) {
      for (const { to } of links.from(queue[i]!, name)) {
        if (seen.has(to) || !g.entries.has(to)) continue;
        seen.add(to);
        if (deep) queue.push(to);
      }
    }
    return [...seen];
  };
  const add = (name: string) => {
    if (taken.some((s) => s.relation === name)) return;
    const one = reach(name, false);
    if (!one.length) return;
    const all = reach(name, true);
    if (all.length > one.length) {
      const step: ViewStep = { relation: name, deep: true };
      out.push({ step, label: stepLabel(g, step), reaches: all.length, like: all.slice(0, 2).map((p) => g.name(p)) });
    }
    out.push({ step: { relation: name }, label: all.length > one.length ? `${stepLabel(g, { relation: name })}, one level` : stepLabel(g, { relation: name }), reaches: one.length, like: one.slice(0, 2).map((p) => g.name(p)) });
  };
  const relations = Object.values(g.mm.relations).filter((r) => r.kind !== 'containment');
  for (const r of [...relations.filter((x) => x.kind === 'composition'), ...relations.filter((x) => x.kind !== 'composition')]) add(r.name);
  const containment = containmentOf(g.mm);
  if (containment) add(containment.name);
  for (const r of relations) if (r.inverse) add(r.inverse);
  return out;
}

/** Every field the entries of a step have, "body" last, for choosing what is sent. */
export function fieldChoices(g: StudioGraph, ids: string[]): { name: string; label: string }[] {
  const out = new Map<string, string>();
  for (const t of typesOf(g, ids)) for (const f of fieldsOf(g.mm, t)) if (!out.has(f.name)) out.set(f.name, g.fieldLabel(f));
  return [...[...out].map(([name, label]) => ({ name, label })), { name: 'body', label: 'Text' }];
}

/** A free name for a view: a file's name, from its title. */
export function viewName(views: Record<string, ViewDefinition>, title: string): string {
  const base =
    title
      .replace(/ł/g, 'l')
      .replace(/Ł/g, 'L')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^[^a-z]+|-+$/g, '')
      .slice(0, 60) || 'view';
  let name = base;
  for (let i = 2; views[name]; i++) name = `${base}-${i}`;
  return name;
}

/** The relations a view's steps follow, each once, for its variants. */
export function stepRelations(view: ViewDefinition): string[] {
  const out: string[] = [];
  const go = (list: ViewStep[]) => list.forEach((s) => (out.includes(s.relation) || out.push(s.relation), go(s.follow ?? [])));
  go(view.follow ?? []);
  return out;
}
