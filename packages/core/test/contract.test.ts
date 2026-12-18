/**
 * ADR "Additive changes, format version in the Publication": the JSON Schemas of the content files
 * are a contract with every content repository (their "$schema" points at them). A content file valid
 * under the released schemas must stay valid: a change may only widen them. The released schemas are
 * kept in test/contract/<version>/; a breaking change needs a new major version of @foligraph/core and
 * a migration ("foligraph migrate"), and then a new baseline.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { configSchema, contentTypeSchema, metaSchema, relationTypeSchema, viewDefinitionSchema } from '../src/index.js';

type Schema = Record<string, unknown>;

const RELEASED = '0.1.0';
const CURRENT: Record<string, Schema> = {
  'content-type.json': contentTypeSchema,
  'relation-type.json': relationTypeSchema,
  'view-definition.json': viewDefinitionSchema,
  'meta.json': metaSchema,
  'config.json': configSchema,
};

const asArray = (v: unknown): unknown[] => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
const isObject = (v: unknown): v is Schema => !!v && typeof v === 'object' && !Array.isArray(v);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The changes that make a document valid under `before` invalid under `after`: removals and narrowings. */
export function schemaBreaks(before: unknown, after: unknown, at = '#'): string[] {
  if (!isObject(before) || !isObject(after)) return same(before, after) || after === true || after === undefined ? [] : [`${at}: changed`];
  const out: string[] = [];
  const types = asArray(after.type);
  if (types.length) {
    for (const t of asArray(before.type)) if (!types.includes(t) && !(t === 'integer' && types.includes('number'))) out.push(`${at}: type "${String(t)}" no longer allowed`);
    if (before.type === undefined) out.push(`${at}: a type is now required`);
  }
  if (after.enum !== undefined) {
    if (before.enum === undefined) out.push(`${at}: values now limited to an enum`);
    else for (const v of asArray(before.enum)) if (!asArray(after.enum).some((w) => same(v, w))) out.push(`${at}: value ${JSON.stringify(v)} removed`);
  }
  if (after.const !== undefined && !same(before.const, after.const)) out.push(`${at}: const changed`);
  if (after.pattern !== undefined && after.pattern !== before.pattern) out.push(`${at}: pattern changed`);
  for (const k of ['minimum', 'exclusiveMinimum', 'minLength', 'minItems', 'minProperties']) {
    if (after[k] !== undefined && (before[k] === undefined || (after[k] as number) > (before[k] as number))) out.push(`${at}: ${k} raised`);
  }
  for (const k of ['maximum', 'exclusiveMaximum', 'maxLength', 'maxItems', 'maxProperties']) {
    if (after[k] !== undefined && (before[k] === undefined || (after[k] as number) < (before[k] as number))) out.push(`${at}: ${k} lowered`);
  }
  for (const name of asArray(after.required)) if (!asArray(before.required).includes(name)) out.push(`${at}: "${String(name)}" is now required`);
  if (after.additionalProperties === false && before.additionalProperties !== false) out.push(`${at}: other properties no longer allowed`);
  else if (isObject(before.additionalProperties) || isObject(after.additionalProperties)) {
    out.push(...schemaBreaks(before.additionalProperties ?? true, after.additionalProperties ?? true, `${at}/additionalProperties`));
  }
  for (const map of ['properties', 'patternProperties', '$defs', 'definitions']) {
    const b = (before[map] ?? {}) as Schema;
    const a = (after[map] ?? {}) as Schema;
    for (const [name, sub] of Object.entries(b)) {
      if (!(name in a)) {
        if (map !== 'properties' || after.additionalProperties === false) out.push(`${at}/${map}/${name}: removed`);
      } else out.push(...schemaBreaks(sub, a[name], `${at}/${map}/${name}`));
    }
  }
  if (Array.isArray(before.items) || Array.isArray(after.items)) {
    if (!same(before.items, after.items)) out.push(`${at}/items: changed`);
  } else if (before.items !== undefined || after.items !== undefined) out.push(...schemaBreaks(before.items ?? true, after.items ?? true, `${at}/items`));
  for (const k of ['oneOf', 'anyOf', 'allOf']) {
    const b = asArray(before[k]);
    const a = asArray(after[k]);
    if (k === 'allOf' ? a.length > b.length : a.length < b.length) out.push(`${at}/${k}: ${k === 'allOf' ? 'a condition added' : 'an option removed'}`);
    b.forEach((sub, i) => i < a.length && out.push(...schemaBreaks(sub, a[i], `${at}/${k}/${i}`)));
  }
  for (const k of ['if', 'then', 'else', 'not', '$ref']) if (!same(before[k], after[k])) out.push(`${at}/${k}: changed`);
  return out;
}

describe('the JSON Schemas of the content files', () => {
  it(`break nothing that was valid under the released ${RELEASED} schemas`, () => {
    const dir = new URL(`./contract/${RELEASED}/`, import.meta.url);
    const released = readdirSync(dir).filter((f) => f.endsWith('.json'));
    expect(released.sort()).toEqual(Object.keys(CURRENT).sort());
    for (const file of released) {
      const before = JSON.parse(readFileSync(new URL(file, dir), 'utf8')) as Schema;
      expect(schemaBreaks(before, { $schema: before.$schema, ...CURRENT[file] }), file).toEqual([]);
    }
  });

  it('name a removed property, a new required one, a narrowed type and a removed enum value as breaks, and an added optional property as none', () => {
    const before = {
      type: 'object',
      additionalProperties: false,
      required: ['type'],
      properties: { type: { type: 'string' }, total: { type: ['number', 'string'] }, kind: { enum: ['page', 'post'] } },
    };
    const after = {
      type: 'object',
      additionalProperties: false,
      required: ['type', 'kind'],
      properties: { type: { type: 'string' }, kind: { enum: ['page'] }, summary: { type: 'string' } },
    };
    expect(schemaBreaks(before, after)).toEqual([
      '#: "kind" is now required',
      '#/properties/total: removed',
      '#/properties/kind: value "post" removed',
    ]);
    expect(schemaBreaks(before, { ...before, properties: { ...before.properties, total: { type: 'number' } } })).toEqual([
      '#/properties/total: type "string" no longer allowed',
    ]);
    expect(schemaBreaks(before, { ...before, properties: { ...before.properties, summary: { type: 'string' } } })).toEqual([]);
  });

  it('are published with @foligraph/core as the code makes them', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { files: string[] };
    expect(pkg.files).toContain('schemas');
    for (const [file, schema] of Object.entries(CURRENT)) {
      const published = JSON.parse(readFileSync(new URL(`../schemas/${file}`, import.meta.url), 'utf8')) as Schema;
      expect(published, file).toEqual({ $schema: 'http://json-schema.org/draft-07/schema#', ...schema });
    }
  });
});
