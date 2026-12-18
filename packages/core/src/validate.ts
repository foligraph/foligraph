/**
 * Validator: the metamodel and view definitions against their JSON Schemas,
 * the content against the metamodel, links between entries and asset
 * references. The Studio, the MCP server and the CLI (Check Run) all call
 * it, so they report the same findings.
 */
import { Ajv, type ErrorObject, type ValidateFunction } from 'ajv';
import { baseProblem, breaches, effectiveGraph } from './based.js';
import { contentTypeSchema, metaSchema, relationTypeSchema, viewDefinitionSchema } from './schemas.js';
import type { Repository, RawJsonFile } from './repository.js';
import { baseName } from './fs.js';
import type {
  ContentEntry,
  ContentGraph,
  ContentType,
  Field,
  FieldValue,
  Finding,
  Metamodel,
  RelationType,
  Rule,
  ViewDefinition,
  ViewStep,
} from './types.js';
import { ancestorsOf, childTypesOf, containmentOf, expandEnd, fieldsOf, hasSlot, heldByPair, isSlot, livesInOwner, ownerOf, ownsType, relationsFrom, relationStartsAt, targetTypesOf } from './types.js';

let compiled:
  | { type: ValidateFunction; relation: ValidateFunction; view: ValidateFunction; meta: ValidateFunction }
  | undefined;

function validators() {
  if (!compiled) {
    const ajv = new Ajv({ allErrors: true, strict: false });
    compiled = {
      type: ajv.compile(contentTypeSchema),
      relation: ajv.compile(relationTypeSchema),
      view: ajv.compile(viewDefinitionSchema),
      meta: ajv.compile(metaSchema),
    };
  }
  return compiled;
}

/** Content-hash asset keys: 64 hex digits of SHA-256 and the file's extension. */
export const ASSET_KEY = /^[0-9a-f]{64}(\.[a-z0-9]+)?$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function schemaFindings(
  file: RawJsonFile,
  errors: ErrorObject[] | null | undefined,
  extra: (pointer: string) => Partial<Finding>,
): Finding[] {
  return (errors ?? []).map((e) => {
    const pointer = e.instancePath || '/';
    const detail = e.keyword === 'enum' ? `${e.message}: ${JSON.stringify(e.params.allowedValues)}` : e.message;
    return {
      code: 'schema',
      severity: 'error' as const,
      file: file.file,
      pointer,
      message: `${file.file} ${pointer}: ${detail}`,
      ...extra(pointer),
    };
  });
}

const MIGRATE = 'run "foligraph migrate relations" to make it a relation type';

/**
 * Validates the content type and relation type files against their JSON
 * Schemas and their meaning. The old format (reference fields, children
 * lists) is reported, with the migration that converts it.
 */
export function validateMetamodel(raw: RawJsonFile[], metamodel: Metamodel, rawRelations: RawJsonFile[] = []): Finding[] {
  const findings: Finding[] = [];
  const v = validators().type;
  for (const file of raw) {
    if (!v(file.data)) {
      const data = file.data as { fields?: { name?: string }[] };
      findings.push(
        ...schemaFindings(file, v.errors, (pointer) => {
          const m = pointer.match(/^\/fields\/(\d+)/);
          const name = m ? data.fields?.[Number(m[1])]?.name : undefined;
          return name ? { field: name } : {};
        }),
      );
      continue;
    }
    const t = file.data as ContentType;
    if (baseName(file.file) !== `${t.name}.json`) {
      findings.push({
        code: 'metamodel.file-name',
        severity: 'error',
        file: file.file,
        message: `Content type "${t.name}" must be stored as ${t.name}.json`,
      });
    }
  }
  const fileOf = new Map(raw.map((r) => [(r.data as { name?: string })?.name, r.file]));
  for (const t of Object.values(metamodel.types)) {
    const file = fileOf.get(t.name);
    const at = file ? { file } : {};
    const seen = new Set<string>();
    const ancestors = ancestorsOf(metamodel, t.name);
    const circle = metamodel.types[ancestors.at(-1) ?? t.name]?.extends;
    if (t.extends && !metamodel.types[t.extends]) {
      findings.push({ code: 'metamodel.unknown-parent', severity: 'error', ...at, message: `Content type "${t.name}" extends the unknown content type "${t.extends}"` });
    } else if (circle === t.name) {
      findings.push({ code: 'metamodel.extends-circle', severity: 'error', ...at, message: `Content type "${t.name}" extends itself: ${[t.name, ...ancestors, t.name].join(' → ')}` });
    }
    for (const f of t.fields ?? []) {
      const from = ancestors.find((a) => metamodel.types[a]?.fields?.some((x) => x.name === f.name));
      if (from && circle !== t.name) {
        findings.push({
          code: 'metamodel.inherited-field',
          severity: 'error',
          ...at,
          field: f.name,
          message: `Content type "${t.name}" defines the field "${f.name}", which it already has from "${from}"`,
        });
      }
      if (f.role) {
        const other = [t.name, ...(circle === t.name ? [] : ancestors)].flatMap((a) => (metamodel.types[a]?.fields ?? []).map((x) => ({ a, x }))).find(({ x }) => x !== f && x.role === f.role);
        const bad = f.type !== 'text' || f.many ? 'must be one text' : other ? `is said twice: by "${f.name}" and by "${other.x.name}"${other.a === t.name ? '' : ` of "${other.a}"`}` : null;
        if (bad) {
          findings.push({ code: 'metamodel.field-role', severity: 'error', ...at, field: f.name, message: `Content type "${t.name}": the field with the role "${f.role}" ${bad}` });
        }
      }
      if (f.name === 'body') {
        findings.push({
          code: 'metamodel.reserved-field',
          severity: 'error',
          ...at,
          field: f.name,
          message: `Content type "${t.name}": the field name "body" is reserved for index.md`,
        });
      }
      if (seen.has(f.name)) {
        findings.push({
          code: 'metamodel.duplicate-field',
          severity: 'error',
          ...at,
          field: f.name,
          message: `Content type "${t.name}" defines the field "${f.name}" twice`,
        });
      }
      seen.add(f.name);
      if (f.type === 'reference') {
        findings.push({
          code: 'metamodel.reference-field',
          severity: 'error',
          ...at,
          field: f.name,
          message: `Content type "${t.name}": "${f.name}" is a reference field, the format before relation types; ${MIGRATE}`,
        });
      }
      if (f.type === 'select' && !f.options?.length) {
        findings.push({
          code: 'metamodel.select-options',
          severity: 'error',
          ...at,
          field: f.name,
          message: `Content type "${t.name}": select field "${f.name}" has no options`,
        });
      }
    }
    if (t.children !== undefined) {
      findings.push({
        code: 'metamodel.children-list',
        severity: 'error',
        ...at,
        message: `Content type "${t.name}" lists its child types ("children"), the format before relation types; run "foligraph migrate relations" to make it the containment relation type`,
      });
    }
  }
  findings.push(...validateRelationTypes(rawRelations, metamodel));
  return findings;
}

/** The relation type files: schema, file names, names and inverses, the pairs' types, the one containment. */
function validateRelationTypes(raw: RawJsonFile[], metamodel: Metamodel): Finding[] {
  const findings: Finding[] = [];
  const v = validators().relation;
  const valid: RelationType[] = [];
  for (const file of raw) {
    const name = (file.data as { name?: string })?.name;
    if (!v(file.data)) {
      findings.push(...schemaFindings(file, v.errors, () => (name ? { relation: name } : {})));
      continue;
    }
    const r = file.data as RelationType;
    if (baseName(file.file) !== `${r.name}.json`) {
      findings.push({
        code: 'metamodel.file-name',
        severity: 'error',
        file: file.file,
        relation: r.name,
        message: `Relation type "${r.name}" must be stored as ${r.name}.json`,
      });
    }
    valid.push(r);
  }
  const fileOf = new Map(raw.map((r) => [(r.data as { name?: string })?.name, r.file]));
  const groups = new Set(Object.values(metamodel.types).map((t) => t.group).filter(Boolean));
  const names = new Map<string, string>();
  for (const r of valid) names.set(r.name, r.name);
  const containments = valid.filter((r) => r.kind === 'containment');
  for (const r of containments.slice(1)) {
    findings.push({
      code: 'metamodel.containment',
      severity: 'error',
      file: fileOf.get(r.name),
      relation: r.name,
      message: `Relation type "${r.name}" is a second containment ("${containments[0]!.name}" is the folder tree); a metamodel has at most one`,
    });
  }
  for (const r of valid) {
    const at = { file: fileOf.get(r.name), relation: r.name };
    const say = (code: string, message: string, field?: string) =>
      findings.push({ code, severity: 'error', ...at, ...(field ? { field } : {}), message: `Relation type "${r.name}": ${message}` });
    if (r.kind !== 'containment' && r.name === 'children') say('metamodel.reserved-relation', '"children" names the child entries (the containment); give the relation another name');
    if (r.inverse) {
      if (r.inverse === 'children') say('metamodel.reserved-relation', 'its inverse may not be "children", which names the child entries');
      const other = names.get(r.inverse);
      if (other !== undefined) say('metamodel.duplicate-relation', `its inverse "${r.inverse}" is already the name of ${other === r.name ? 'this relation' : `the relation "${other}"`}`);
      else names.set(r.inverse, r.name);
    }
    if (r.kind === 'containment') {
      if (r.props?.length) say('metamodel.containment', 'a containment has no edge properties: its edges are folders');
      if (r.required) say('metamodel.containment', 'a containment cannot be required');
    }
    if (r.into !== undefined) {
      const into = valid.find((x) => x.name === r.into);
      if (r.kind !== 'composition') say('metamodel.into', 'only what something is made of (a composition) goes into a place ("into")');
      if (!into || into === r) say('metamodel.into', `its targets go into "${r.into}", which is ${into ? 'the relation itself' : 'no relation type'}`);
      else {
        if (into.kind === 'containment' || into.many) say('metamodel.into', `its targets go into "${r.into}", which must name one entry`);
        const lost = r.allow.flatMap((p) => expandEnd(metamodel, p.from) ?? []).filter((t) => metamodel.types[t] && !relationStartsAt(metamodel, into, t));
        if (lost.length) say('metamodel.into', `its targets go into "${r.into}", which does not start at ${[...new Set(lost)].join(', ')}`);
      }
      if (!Object.keys(metamodel.types).some((t) => isSlot(metamodel, t))) say('metamodel.into', `its targets go into "${r.into}", but no content type marks the place for them ("slot")`);
    }
    if (!r.allow.length) say('metamodel.relation-pairs', 'it allows no pair of content types ("allow" is empty)');
    for (const pair of r.allow) {
      if (r.kind !== 'containment' && (pair.many !== undefined || pair.required !== undefined)) {
        say('metamodel.pair-count', `the pair ${pair.from.join(', ')} → ${pair.to.join(', ')} says how many; only those of a containment do, another relation type says it once, with its own "many" and "required"`);
      }
      for (const end of [...pair.from, ...pair.to]) {
        if (end === '*') continue;
        if (end.startsWith('@')) {
          if (!groups.has(end.slice(1))) say('metamodel.unknown-group', `it names the group "${end.slice(1)}", which no content type belongs to`);
        } else if (!metamodel.types[end]) say('metamodel.unknown-type', `it names the unknown content type "${end}"`);
      }
    }
    const seen = new Set<string>();
    for (const p of r.props ?? []) {
      if (seen.has(p.name)) say('metamodel.duplicate-field', `it defines the edge property "${p.name}" twice`, p.name);
      seen.add(p.name);
      if (p.name === 'to') say('metamodel.reserved-field', 'the edge property name "to" is reserved for the target', p.name);
      if (p.type === 'select' && !p.options?.length) say('metamodel.select-options', `select property "${p.name}" has no options`, p.name);
    }
  }
  return findings;
}

/** Every name a view may follow: relation types, their inverses, and "children" (the child entries). */
export function followableNames(metamodel: Metamodel): Set<string> {
  const names = new Set<string>(['children']);
  for (const r of Object.values(metamodel.relations ?? {})) {
    names.add(r.name);
    if (r.inverse) names.add(r.inverse);
  }
  return names;
}

function allFieldNames(metamodel: Metamodel): Set<string> {
  const names = new Set<string>(['body']);
  for (const t of Object.values(metamodel.types)) for (const f of t.fields ?? []) names.add(f.name);
  return names;
}

/** Validates the view definitions against their JSON Schema, the metamodel and the content. */
export function validateViews(
  raw: RawJsonFile[],
  views: Record<string, ViewDefinition>,
  metamodel: Metamodel,
  graph?: ContentGraph,
): Finding[] {
  const findings: Finding[] = [];
  const v = validators().view;
  const valid = new Set<string>();
  for (const file of raw) {
    const name = (file.data as { name?: string })?.name;
    if (!v(file.data)) {
      findings.push(...schemaFindings(file, v.errors, () => (name ? { view: name } : {})));
      continue;
    }
    if (baseName(file.file) !== `${name}.json`) {
      findings.push({
        code: 'view.file-name',
        severity: 'error',
        file: file.file,
        view: name,
        message: `View "${name}" must be stored as ${name}.json`,
      });
    }
    valid.add(name!);
  }
  const relations = followableNames(metamodel);
  // A relation named among the fields gives its targets' paths without following it; a field group may name relations and inverses.
  const fields = new Set([...allFieldNames(metamodel), ...[...relations].filter((r) => r !== 'children' && r !== containmentOf(metamodel)?.name)]);
  const checkFields = (view: string, list: string[] | undefined, where: string) => {
    for (const f of list ?? []) {
      if (!fields.has(f)) {
        findings.push({
          code: 'view.unknown-field',
          severity: 'error',
          view,
          field: f,
          message: `View "${view}"${where} names the field "${f}", which no content type has`,
        });
      }
    }
  };
  const checkRelations = (view: string, list: string[] | undefined, where: string) => {
    for (const r of list ?? []) {
      if (!relations.has(r)) {
        findings.push({
          code: 'view.unknown-relation',
          severity: 'error',
          view,
          relation: r,
          message: `View "${view}"${where} follows "${r}", which is neither "children" nor a relation type (or its inverse)`,
        });
      }
    }
  };
  const checkRules = (view: string, rules: Rule[] | undefined, where: string) => {
    for (const r of rules ?? []) {
      if (r.field !== undefined) checkFields(view, [r.field], where);
      if (r.relation !== undefined) checkRelations(view, [r.relation], where);
      if (r.type !== undefined && !metamodel.types[r.type]) {
        findings.push({ code: 'view.unknown-type', severity: 'error', view, message: `View "${view}"${where} has a rule on the unknown content type "${r.type}"` });
      }
      if (r.relation !== undefined && typeof r.is === 'string' && graph && !graph.has(r.is)) {
        findings.push({ code: 'view.unknown-entry', severity: 'error', view, relation: r.relation, message: `View "${view}"${where} has a rule on the content entry "${r.is}", which does not exist` });
      }
    }
  };
  /** A step's result is found under its relation's name, so a name is followed once from one place. */
  const checkSteps = (view: string, steps: ViewStep[] | undefined, way: string[]) => {
    const seen = new Set(way.slice(-1).filter((w) => w.endsWith('*')).map((w) => w.slice(0, -1)));
    for (const s of steps ?? []) {
      const here = [...way, s.relation];
      const where = ` (step ${here.map((w) => (w.endsWith('*') ? w.slice(0, -1) : w)).join(' > ')})`;
      checkRelations(view, [s.relation], where);
      checkFields(view, s.fields, where);
      checkRules(view, s.where, where);
      if (seen.has(s.relation)) {
        findings.push({ code: 'view.repeated-step', severity: 'error', view, relation: s.relation, message: `View "${view}"${where} follows "${s.relation}" twice from the same place` });
      }
      seen.add(s.relation);
      checkSteps(view, s.follow, [...way, s.deep ? `${s.relation}*` : s.relation]);
    }
  };
  for (const view of Object.values(views)) {
    if (!valid.has(view.name)) continue;
    if ('type' in view.root && !metamodel.types[view.root.type]) {
      findings.push({
        code: 'view.unknown-type',
        severity: 'error',
        view: view.name,
        message: `View "${view.name}" is rooted at the unknown content type "${view.root.type}"`,
      });
    }
    if ('entry' in view.root && graph && !graph.has(view.root.entry)) {
      findings.push({
        code: 'view.unknown-root',
        severity: 'error',
        view: view.name,
        entry: view.root.entry,
        message: `View "${view.name}" is rooted at the content entry "${view.root.entry}", which does not exist`,
      });
    }
    if ('entry' in view.root && graph?.get(view.root.entry)?.abstract) {
      findings.push({
        code: 'view.prototype',
        severity: 'error',
        view: view.name,
        entry: view.root.entry,
        message: `View "${view.name}" is rooted at the content entry "${view.root.entry}", which is a prototype: applications do not get it`,
      });
    }
    checkFields(view.name, view.fields, '');
    checkRelations(view.name, view.relations, '');
    checkRules(view.name, view.where, ' (its start)');
    checkSteps(view.name, view.follow, []);
    for (const [vn, variant] of Object.entries(view.variants ?? {})) {
      checkFields(view.name, variant.fields, ` (variant "${vn}")`);
      checkRelations(view.name, variant.relations, ` (variant "${vn}")`);
    }
    for (const fr of view.fragments ?? []) {
      if (fr.by === 'fields') {
        for (const [g, list] of Object.entries(fr.groups)) checkFields(view.name, list, ` (field group "${g}")`);
      }
    }
  }
  return findings;
}

function valueOk(f: Field, v: FieldValue): string | undefined {
  switch (f.type) {
    case 'text':
      if (typeof v !== 'string') return 'must be text';
      if (f.maxLength && v.length > f.maxLength) return `must be at most ${f.maxLength} characters`;
      return;
    case 'markdown':
      return typeof v === 'string' ? undefined : 'must be Markdown text';
    case 'number':
      return typeof v === 'number' && Number.isFinite(v) ? undefined : 'must be a number';
    case 'boolean':
      return typeof v === 'boolean' ? undefined : 'must be true or false';
    case 'date':
      return typeof v === 'string' && DATE.test(v) && !Number.isNaN(Date.parse(v)) ? undefined : 'must be a date (YYYY-MM-DD)';
    case 'datetime':
      return typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? undefined : 'must be an ISO date and time';
    case 'select':
      return typeof v === 'string' && f.options?.includes(v) ? undefined : `must be one of ${JSON.stringify(f.options)}`;
    case 'reference':
      return typeof v === 'string' && v.length > 0 ? undefined : 'must be the path of a content entry';
    case 'asset':
      return typeof v === 'string' && ASSET_KEY.test(v) ? undefined : 'must be an asset key (SHA-256 of the content and its extension)';
    case 'json':
      return;
  }
}

/**
 * Validates one entry against its content type and the graph (links), both
 * with what comes from their bases. What is wrong with that is said once, at
 * the entry that says it; and what is only a base may leave things open.
 */
export function validateEntry(entry: ContentEntry, metamodel: Metamodel, graph: ContentGraph): Finding[] {
  const findings: Finding[] = [];
  const type = metamodel.types[entry.type];
  if (!type) {
    findings.push({
      code: 'content.unknown-type',
      severity: 'error',
      entry: entry.path,
      message: `Content entry "${entry.path}" has the unknown content type "${entry.type}"`,
    });
    return findings;
  }
  if (type.abstract) {
    findings.push({
      code: 'content.abstract-type',
      severity: 'error',
      entry: entry.path,
      message: `Content entry "${entry.path}" has the abstract content type "${type.name}": give it a type that extends it`,
    });
  }
  const fields = fieldsOf(metamodel, type.name);
  const defined = new Map(fields.map((f) => [f.name, f]));
  for (const name of Object.keys(entry.fields)) {
    if (!defined.has(name)) {
      findings.push({
        code: 'content.unknown-field',
        severity: 'error',
        entry: entry.path,
        field: name,
        message: `Content entry "${entry.path}" holds the field "${name}", which the content type "${type.name}" does not define`,
      });
    }
  }
  for (const f of fields) {
    const v = entry.fields[f.name];
    if (v === undefined || v === null || (f.many && Array.isArray(v) && v.length === 0)) {
      if (f.required && !entry.abstract) {
        findings.push({
          code: 'content.required',
          severity: 'error',
          entry: entry.path,
          field: f.name,
          message: `Content entry "${entry.path}": the field "${f.name}" is required`,
        });
      }
      continue;
    }
    if (entry.taken?.fields[f.name]) continue;
    const values = f.many ? v : [v];
    if (f.many && !Array.isArray(v)) {
      findings.push({
        code: 'content.value',
        severity: 'error',
        entry: entry.path,
        field: f.name,
        message: `Content entry "${entry.path}": the field "${f.name}" must be a list`,
      });
      continue;
    }
    for (const item of values as FieldValue[]) {
      const problem = valueOk(f, item);
      if (problem) {
        findings.push({
          code: 'content.value',
          severity: 'error',
          entry: entry.path,
          field: f.name,
          message: `Content entry "${entry.path}": the field "${f.name}" ${problem}`,
        });
        continue;
      }
      if (f.type === 'reference') {
        const target = graph.get(item as string);
        if (!target) {
          findings.push({
            code: 'content.broken-link',
            severity: 'error',
            entry: entry.path,
            field: f.name,
            message: `Content entry "${entry.path}": the field "${f.name}" refers to "${item}", which does not exist`,
          });
        } else if (f.to && !f.to.includes(target.type)) {
          findings.push({
            code: 'content.link-type',
            severity: 'error',
            entry: entry.path,
            field: f.name,
            message: `Content entry "${entry.path}": the field "${f.name}" refers to "${item}" of type "${target.type}", but allows only ${f.to.join(', ')}`,
          });
        }
      }
    }
  }
  findings.push(...validateEdges(entry, type, metamodel, graph));
  // Where its folder may not hold it at all, that is said below. A prototype is a pattern, and belongs to none.
  const holder = graph.get(entry.path.slice(0, Math.max(0, entry.path.lastIndexOf('/'))));
  if (!entry.abstract && livesInOwner(metamodel, type.name) && !ownerOf(graph, metamodel, entry.path) && (!holder?.type || (childTypesOf(metamodel, holder.type)?.includes(type.name) ?? true))) {
    const owners = Object.keys(metamodel.types).filter((t) => !metamodel.types[t]!.abstract && ownsType(metamodel, t, type.name));
    findings.push({
      code: 'content.no-owner',
      severity: 'error',
      entry: entry.path,
      relation: containmentOf(metamodel)!.name,
      message: `Content entry "${entry.path}": a ${type.name} lives only in the entry it belongs to (${owners.join(', ')}), and this one stands on its own`,
    });
  }
  const allowed = childTypesOf(metamodel, type.name);
  if (allowed) {
    for (const c of entry.children) {
      const child = graph.get(c);
      if (child && child.type && !allowed.includes(child.type)) {
        findings.push({
          code: 'content.child-type',
          severity: 'error',
          entry: c,
          relation: containmentOf(metamodel)?.name,
          message: `Content entry "${c}": a ${child.type} may not be a child of "${entry.path}" (${type.name} allows ${allowed.join(', ') || 'no children'})`,
        });
      }
    }
  }
  for (const { pair, children } of heldByPair(graph, metamodel, entry.path)) {
    const relation = containmentOf(metamodel)!.name;
    const kinds = pair.to.join(' or ');
    if (pair.many === false && children.length > 1) {
      findings.push({ code: 'content.relation-many', severity: 'error', entry: entry.path, relation, message: `Content entry "${entry.path}": it may hold one ${kinds}, not ${children.length}` });
    }
    if (pair.required && !children.length && !entry.abstract) {
      findings.push({ code: 'content.required', severity: 'error', entry: entry.path, relation, message: `Content entry "${entry.path}": it has to hold a ${kinds}` });
    }
  }
  return findings;
}

/** An entry's edges against the relation types: source and target types, how many, the targets, the edge properties. */
function validateEdges(entry: ContentEntry, type: ContentType, metamodel: Metamodel, graph: ContentGraph): Finding[] {
  const findings: Finding[] = [];
  const say = (code: string, relation: string, message: string, field?: string, severity: Finding['severity'] = 'error') =>
    findings.push({ code, severity, entry: entry.path, relation, ...(field ? { field } : {}), message: `Content entry "${entry.path}": ${message}` });
  for (const [name, edges] of Object.entries(entry.relations ?? {})) {
    const r = metamodel.relations?.[name];
    if (!r) {
      say('content.unknown-relation', name, `it has edges of "${name}", which is not a relation type`);
      continue;
    }
    if (r.kind === 'containment') {
      say('content.containment-edge', name, `"${name}" is the folder tree: its child entries are its subfolders, not edges in meta.json`);
      continue;
    }
    if (!relationStartsAt(metamodel, r, type.name)) {
      say('content.relation-source', name, `the relation "${name}" does not start at the content type "${type.name}"`);
      continue;
    }
    if (!r.many && edges.length > 1) say('content.relation-many', name, `the relation "${name}" holds one target, not ${edges.length}`);
    const targets = targetTypesOf(metamodel, r, type.name);
    const props = new Map((r.props ?? []).map((p) => [p.name, p]));
    const seen = new Set<string>();
    for (const e of edges) {
      if (seen.has(e.to)) say('content.duplicate-edge', name, `the relation "${name}" points at "${e.to}" twice`);
      seen.add(e.to);
      const target = graph.get(e.to);
      if (target?.abstract && !entry.abstract && !(r.kind === 'composition' && r.many)) {
        say('content.prototype', name, `the relation "${name}" points at "${e.to}", which is a prototype: applications do not get it`, undefined, 'warning');
      }
      if (entry.taken?.relations[name]?.[e.to]) continue;
      if (!target) say('content.broken-link', name, `the relation "${name}" points at "${e.to}", which does not exist`);
      else if (targets && !targets.includes(target.type)) {
        say('content.link-type', name, `the relation "${name}" points at "${e.to}" of type "${target.type}", but allows only ${targets.join(', ') || 'no target'} from ${type.name}`);
      }
      const owner = r.kind === 'composition' ? ownerOf(graph, metamodel, e.to) : null;
      if (owner && owner !== entry.path) say('content.owned-part', name, `the relation "${name}" points at "${e.to}", which belongs to "${owner}" and goes with it; take it out of there to share it`);
      for (const [p, value] of Object.entries(e.props ?? {})) {
        const def = props.get(p);
        if (!def) {
          say('content.unknown-prop', name, `the edge "${name}" → "${e.to}" holds the property "${p}", which the relation does not define`, p);
          continue;
        }
        if (value === null) continue;
        if (def.many && !Array.isArray(value)) {
          say('content.value', name, `the edge property "${p}" (${name} → ${e.to}) must be a list`, p);
          continue;
        }
        for (const item of (def.many ? value : [value]) as FieldValue[]) {
          const problem = valueOk(def, item);
          if (problem) say('content.value', name, `the edge property "${p}" (${name} → ${e.to}) ${problem}`, p);
        }
      }
      for (const def of props.values()) {
        const v = e.props?.[def.name];
        if (def.required && (v === undefined || v === null || (Array.isArray(v) && !v.length))) {
          say('content.required', name, `the edge property "${def.name}" (${name} → ${e.to}) is required`, def.name);
        }
      }
    }
  }
  for (const r of Object.values(metamodel.relations ?? {})) {
    if (!r.required || entry.abstract || r.kind === 'containment' || !relationStartsAt(metamodel, r, type.name)) continue;
    if (!entry.relations?.[r.name]?.length) say('content.required', r.name, `the relation "${r.name}" is required`);
  }
  // What goes into another entry needs its place there.
  for (const r of relationsFrom(metamodel, type.name)) {
    const into = r.into && metamodel.relations[r.into];
    if (!into || !entry.relations?.[r.name]?.length) continue;
    const at = entry.relations[into.name]?.[0]?.to;
    if (!at && !into.required && !entry.abstract) say('content.no-place', r.name, `the targets of "${r.name}" have no place: the relation "${into.name}" names no entry they go into`);
    else if (at && graph.has(at) && !hasSlot(graph, metamodel, at)) say('content.no-place', r.name, `the targets of "${r.name}" have no place: "${at}" ("${into.name}") has no part that marks it`);
  }
  return findings;
}

/** Validates the content against the metamodel: every entry. */
export function validateContent(raw: RawJsonFile[], content: ContentGraph, metamodel: Metamodel): Finding[] {
  const findings: Finding[] = [];
  const graph = effectiveGraph(content, metamodel);
  const v = validators().meta;
  const badMeta = new Set<string>();
  for (const file of raw) {
    if (!v(file.data)) {
      const entry = file.file.split('/').slice(1, -1).join('/');
      badMeta.add(entry);
      findings.push(...schemaFindings(file, v.errors, () => ({ entry })));
    }
  }
  for (const entry of content.values()) findings.push(...validateBase(entry, graph, metamodel));
  for (const entry of graph.values()) {
    // What has no file has nothing wrong of its own.
    if (badMeta.has(entry.path) || !entry.type || entry.echo) continue;
    findings.push(...validateEntry(entry, metamodel, graph));
  }
  findings.push(...validateParts(graph, metamodel));
  return findings;
}

/** What an entry, as its file says it, is based on, and what it changes though its base locks it. */
function validateBase(entry: ContentEntry, graph: ContentGraph, metamodel: Metamodel): Finding[] {
  const problem = baseProblem(graph, metamodel, entry.path);
  const say = (code: string, message: string, about: Partial<Finding> = {}): Finding => ({ code, severity: 'error', entry: entry.path, ...about, message: `Content entry "${entry.path}": ${message}` });
  if (problem === 'missing') return [say('content.broken-base', `it is based on "${entry.basedOn}", which does not exist`)];
  if (problem === 'circle') return [say('content.base-circle', `it is based on itself, by way of "${entry.basedOn}"`)];
  if (problem === 'type') return [say('content.base-type', `it is based on "${entry.basedOn}" of type "${graph.get(entry.basedOn!)!.type}", but a ${entry.type} may be based only on a ${[entry.type, ...ancestorsOf(metamodel, entry.type)].join(' or a ')}`)];
  const locks = graph.get(entry.path)!.taken?.locks;
  if (!locks) return [];
  return breaches(metamodel, entry, locks).map((b) =>
    b.field
      ? say('content.locked', `it has its own ${b.field === 'body' ? 'text' : `"${b.field}"`}, which "${b.by}" locks`, { field: b.field })
      : say('content.locked', `it hides, replaces or changes "${b.to}" of the relation "${b.relation}", which "${b.by}" locks`, { relation: b.relation! }),
  );
}

/** The circles of parts: an entry that is a part of itself, by composition edges and child folders. Each is reported once. */
function validateParts(graph: ContentGraph, metamodel: Metamodel): Finding[] {
  const findings: Finding[] = [];
  const compositions = Object.values(metamodel.relations ?? {}).filter((r) => r.kind === 'composition').map((r) => r.name);
  if (!compositions.length) return findings;
  const done = new Set<string>();
  const way: string[] = [];
  const visit = (path: string) => {
    const at = way.indexOf(path);
    if (at >= 0) {
      const circle = way.slice(at);
      findings.push({
        code: 'content.part-circle',
        severity: 'error',
        entry: path,
        message: `Content entry "${path}" is a part of itself: ${[...circle, path].join(' → ')}`,
      });
      return;
    }
    const e = graph.get(path);
    if (!e || done.has(path)) return;
    way.push(path);
    for (const r of compositions) for (const edge of e.relations?.[r] ?? []) visit(edge.to);
    for (const c of e.children) visit(c);
    way.pop();
    done.add(path);
  };
  for (const e of graph.values()) if (!e.echo) visit(e.path);
  return findings;
}

/** Every check of a working copy: what the Check Run runs in CI and the Studio shows. */
export function validateRepository(repo: Repository): Finding[] {
  return [
    ...repo.findings,
    ...validateMetamodel(repo.raw.types, repo.metamodel, repo.raw.relations),
    ...validateViews(repo.raw.views, repo.views, repo.metamodel, repo.graph),
    ...validateContent(repo.raw.metas, repo.graph, repo.metamodel),
  ];
}

// ---------- binaries ----------

const BINARY_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'ico', 'bmp', 'tif', 'tiff', 'pdf', 'zip', 'gz', 'mp3', 'mp4', 'mov', 'webm', 'wav', 'woff', 'woff2', 'ttf', 'otf', 'psd', 'docx', 'xlsx', 'pptx']);

/** True if the bytes look binary: a NUL byte, or many control characters, in the first 8 kB. */
export function looksBinary(bytes: Uint8Array): boolean {
  const n = Math.min(bytes.length, 8192);
  let control = 0;
  for (let i = 0; i < n; i++) {
    const b = bytes[i]!;
    if (b === 0) return true;
    if (b < 7 || (b > 13 && b < 32)) control++;
  }
  return n > 0 && control / n > 0.1;
}

/** A finding for each binary file in the repository: assets belong in object storage. */
export async function findBinaryFiles(
  files: string[],
  read: (file: string) => Promise<Uint8Array>,
): Promise<Finding[]> {
  const findings: Finding[] = [];
  for (const file of files) {
    const ext = file.includes('.') ? file.slice(file.lastIndexOf('.') + 1).toLowerCase() : '';
    // A known binary extension, or bytes that look binary (a renamed binary is still one).
    if (BINARY_EXTENSIONS.has(ext) || looksBinary(await read(file))) {
      findings.push({
        code: 'repo.binary-file',
        severity: 'error',
        file,
        message: `"${file}" is a binary file; binary assets belong in object storage, referenced by their key`,
      });
    }
  }
  return findings;
}

export function formatFinding(f: Finding): string {
  const where = [f.view && `view ${f.view}`, f.entry, f.field && `field ${f.field}`].filter(Boolean).join(' / ');
  return `${f.severity.toUpperCase()} [${f.code}]${where ? ` ${where}:` : ''} ${f.message}`;
}
