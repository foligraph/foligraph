/**
 * The field-level merge of content files, without git or Node: the helper's
 * GitService and the Studio's browser mode (BrowserGit) both use it, so a
 * conflict is the same Conflict whichever of them merged.
 */
import { stableJson, trimTrailingSlashes } from '@foligraph/core';
import type { Conflict } from './api.js';
import { HelperError } from './errors.js';

const CHANGE_NAME = /^[a-z0-9][a-z0-9._-]*$/;

/** Change names are lower-case slugs, e.g. "spring-campaign". */
export function validateChangeName(name: string): void {
  if (!CHANGE_NAME.test(name) || name.includes('..') || name.endsWith('.lock') || name.endsWith('.')) {
    throw new HelperError(`Invalid change name "${name}": use a lower-case slug such as "spring-campaign"`, {
      code: 'invalid-name',
    });
  }
}

/** Repository-relative paths only: no option-looking, absolute or parent paths, nothing in .git. */
export function assertRepoPath(p: string): void {
  const segs = p.split('/');
  if (!p || p.startsWith('-') || p.startsWith('/') || /^[a-zA-Z]:/.test(p) || segs.includes('..') || segs.some((s) => s.toLowerCase() === '.git')) {
    throw new HelperError(`Invalid repository path "${p}"`, { code: 'invalid-path' });
  }
}

export function canonical(value: unknown): string {
  if (value === undefined) return 'undefined';
  return JSON.stringify(value, (_k, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
      : v,
  );
}

const same = (a: unknown, b: unknown) => canonical(a) === canonical(b);

type Json = Record<string, unknown>;

/** Three-way merge of two maps key by key; keys changed differently on both sides are conflicts. */
export function mergeMaps(base: Json | undefined, ours: Json, theirs: Json) {
  const merged: Json = {};
  const conflicts: { key: string; ours: unknown; theirs: unknown }[] = [];
  const keys = [...new Set([...Object.keys(ours), ...Object.keys(theirs), ...Object.keys(base ?? {})])];
  for (const k of keys) {
    const b = base?.[k];
    const o = ours[k];
    const t = theirs[k];
    let v: unknown;
    if (same(o, t)) v = o;
    else if (same(o, b)) v = t;
    else if (same(t, b)) v = o;
    else {
      conflicts.push({ key: k, ours: o ?? null, theirs: t ?? null });
      v = o;
    }
    if (v !== undefined) merged[k] = v;
  }
  return { merged, conflicts };
}

export function parseJsonObject(text: string | null): Json | undefined {
  if (text === null) return undefined;
  try {
    const v = JSON.parse(text) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : undefined;
  } catch {
    return undefined;
  }
}

export interface MetaMerge {
  merged: Json;
  fieldConflicts: { key: string; ours: unknown; theirs: unknown }[];
}

/** The conflict key of a relation's edges: "relations.<name>" (a field name has no dot). */
export const RELATION_KEY = 'relations.';

const isMap = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Field-level merge of three meta.json versions: field by field, and the
 * edges relation by relation (a conflict on "relations.<name>"); undefined
 * if it needs a whole-file decision.
 */
export function mergeMeta(base: string | null, ours: string | null, theirs: string | null): MetaMerge | undefined {
  const o = parseJsonObject(ours);
  const t = parseJsonObject(theirs);
  if (!o || !t) return undefined;
  const b = parseJsonObject(base);
  const { fields: of = {}, relations: or = {}, ...orest } = o;
  const { fields: tf = {}, relations: tr = {}, ...trest } = t;
  const { fields: bf, relations: br, ...brest } = b ?? {};
  if (!isMap(of) || !isMap(tf) || !isMap(or) || !isMap(tr)) return undefined;
  const top = mergeMaps(b ? brest : undefined, orest, trest);
  if (top.conflicts.length) return undefined;
  const fields = mergeMaps(isMap(bf) ? bf : undefined, of, tf);
  const relations = mergeMaps(isMap(br) ? br : undefined, or, tr);
  const merged: Json = { ...top.merged, fields: fields.merged };
  if (Object.keys(relations.merged).length) merged.relations = relations.merged;
  return {
    merged,
    fieldConflicts: [...fields.conflicts, ...relations.conflicts.map((c) => ({ ...c, key: RELATION_KEY + c.key }))],
  };
}

/** The three versions of a file in a merge: null where it does not exist. */
export interface Stages {
  base: string | null;
  ours: string | null;
  theirs: string | null;
}

/** The content entry a file belongs to ("" if it is no entry's meta.json or index.md). */
export function entryOf(contentDir: string, file: string): string {
  const prefix = trimTrailingSlashes(contentDir) + '/';
  if (!file.startsWith(prefix)) return '';
  const rest = file.slice(prefix.length);
  const i = rest.lastIndexOf('/');
  const name = rest.slice(i + 1);
  if (name !== 'meta.json' && name !== 'index.md') return '';
  return i < 0 ? '' : rest.slice(0, i);
}

/** The text of an entry's meta.json merged field by field, if no field changed on both sides; else null. */
export function autoMerge(contentDir: string, file: string, s: Stages): string | null {
  if (!entryOf(contentDir, file) || !file.endsWith('/meta.json')) return null;
  const m = mergeMeta(s.base, s.ours, s.theirs);
  return m && m.fieldConflicts.length === 0 ? stableJson(m.merged) : null;
}

/**
 * The conflicts of one file, by entry and field: a meta.json gives one
 * Conflict per field (and per relation, "relations.<name>") changed on both
 * sides, index.md the field "body", any other file the field "".
 */
export function conflictsOfFile(contentDir: string, file: string, s: Stages): Conflict[] {
  const entry = entryOf(contentDir, file);
  if (entry && file.endsWith('/meta.json')) {
    const m = mergeMeta(s.base, s.ours, s.theirs);
    if (m?.fieldConflicts.length) return m.fieldConflicts.map((c) => ({ entry, field: c.key, file, ours: c.ours, theirs: c.theirs }));
    return [{ entry, field: '', file, ours: parseJsonObject(s.ours) ?? s.ours, theirs: parseJsonObject(s.theirs) ?? s.theirs }];
  }
  if (entry && file.endsWith('/index.md')) return [{ entry, field: 'body', file, ours: s.ours, theirs: s.theirs }];
  return [{ entry: '', field: '', file, ours: s.ours, theirs: s.theirs }];
}

export interface Pick {
  file: string;
  field: string;
  value: unknown;
}

/**
 * What the picked values of one conflicting file make of it: deleted (a
 * null whole-file or body pick), written, or still open while some of its
 * fields have no pick yet.
 */
export function applyPicks(file: string, picks: Pick[], s: Stages): { delete: true } | { text: string } | { open: true } {
  const whole = picks.find((p) => p.field === '' || p.field === 'body');
  if (whole) {
    if (whole.value === null || whole.value === undefined) return { delete: true };
    return { text: typeof whole.value === 'string' ? whole.value : stableJson(whole.value) };
  }
  const m = file.endsWith('/meta.json') ? mergeMeta(s.base, s.ours, s.theirs) : undefined;
  if (!m) throw new HelperError(`"${file}" needs a whole-file resolution (field "")`, { code: 'invalid-request' });
  const fields = m.merged.fields as Json;
  const relations = (m.merged.relations ?? {}) as Json;
  for (const p of picks) {
    if (!m.fieldConflicts.some((c) => c.key === p.field)) {
      throw new HelperError(`"${file}" has no conflict on the field "${p.field}"`, { code: 'invalid-request' });
    }
    const [into, key] = p.field.startsWith(RELATION_KEY) ? [relations, p.field.slice(RELATION_KEY.length)] : [fields, p.field];
    if (p.value === null || p.value === undefined) delete into[key];
    else into[key] = p.value;
  }
  if (m.fieldConflicts.some((c) => !picks.some((p) => p.field === c.key))) return { open: true };
  if (Object.keys(relations).length) m.merged.relations = relations;
  else delete m.merged.relations;
  return { text: stableJson(m.merged) };
}
