/**
 * JSON Schemas of the metamodel (one content type per file), the view
 * definitions and the repository configuration. They are also written to
 * schemas/*.json of the package, for editors' "$schema" references.
 */

const NAME = '^[A-Za-z][A-Za-z0-9_-]*$';
/** A group of content types: lower case. */
const GROUP = '^[a-z][a-z0-9-]*$';
/** A child type: a content type's name or "@<group>". */
const CHILD = '^(@[a-z][a-z0-9-]*|[A-Za-z][A-Za-z0-9_-]*)$';
/** One end of a relation pair: a content type's name, "@<group>" or "*" (any type). */
const END = '^(\\*|@[a-z][a-z0-9-]*|[A-Za-z][A-Za-z0-9_-]*)$';

export const fieldSchema = {
  type: 'object',
  required: ['name', 'type'],
  additionalProperties: false,
  properties: {
    name: { type: 'string', pattern: NAME },
    type: {
      enum: ['text', 'markdown', 'number', 'boolean', 'date', 'datetime', 'select', 'reference', 'asset', 'json'],
    },
    label: { type: 'string' },
    description: { type: 'string' },
    required: { type: 'boolean' },
    many: { type: 'boolean' },
    options: { type: 'array', items: { type: 'string' }, minItems: 1 },
    to: { type: 'array', items: { type: 'string', pattern: NAME }, minItems: 1 },
    maxLength: { type: 'integer', minimum: 1 },
    condition: { type: 'boolean' },
    role: { enum: ['title', 'slug'] },
  },
} as const;

export const contentTypeSchema = {
  $id: 'https://foligraph.com/schemas/content-type.json',
  title: 'Content type',
  type: 'object',
  required: ['name', 'fields'],
  additionalProperties: false,
  properties: {
    $schema: { type: 'string' },
    name: { type: 'string', pattern: NAME },
    label: { type: 'string' },
    description: { type: 'string' },
    fields: { type: 'array', items: fieldSchema },
    extends: { type: 'string', pattern: NAME },
    abstract: { type: 'boolean' },
    /** Old format: replaced by the containment relation type ("foligraph migrate relations"). */
    children: { type: 'array', items: { type: 'string', pattern: CHILD } },
    group: { type: 'string', pattern: GROUP },
    /** Where its parts stand, and the place of a page in its layout: never how it looks. */
    arrange: { enum: ['row', 'column'] },
    slot: { type: 'boolean' },
  },
} as const;

const endsSchema = { type: 'array', items: { type: 'string', pattern: END }, minItems: 1 } as const;

/** Edge properties: value fields, never a reference. */
const { role: _role, ...propFields } = fieldSchema.properties;
const propSchema = {
  ...fieldSchema,
  properties: {
    ...propFields,
    type: { enum: ['text', 'markdown', 'number', 'boolean', 'date', 'datetime', 'select', 'asset', 'json'] },
  },
} as const;

export const relationTypeSchema = {
  $id: 'https://foligraph.com/schemas/relation-type.json',
  title: 'Relation type',
  type: 'object',
  required: ['name', 'allow'],
  additionalProperties: false,
  properties: {
    $schema: { type: 'string' },
    name: { type: 'string', pattern: NAME },
    label: { type: 'string' },
    description: { type: 'string' },
    kind: { enum: ['containment', 'composition'] },
    /** Where the targets go: into the place marked in what this other relation of the source names. */
    into: { type: 'string', pattern: NAME },
    allow: {
      type: 'array',
      items: {
        type: 'object',
        required: ['from', 'to'],
        additionalProperties: false,
        properties: { from: endsSchema, to: endsSchema, many: { type: 'boolean' }, required: { type: 'boolean' } },
      },
    },
    many: { type: 'boolean' },
    required: { type: 'boolean' },
    inverse: { type: 'string', pattern: NAME },
    inverseLabel: { type: 'string' },
    condition: { type: 'boolean' },
    props: { type: 'array', items: propSchema },
  },
} as const;

/** An edge in meta.json: the target entry's path, or the path with the edge's properties. */
const edgeSchema = {
  oneOf: [
    { type: 'string', minLength: 1 },
    { type: 'object', required: ['to'], properties: { to: { type: 'string', minLength: 1 } } },
  ],
} as const;

const variantSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    fields: { type: 'array', items: { type: 'string' } },
    depth: { type: 'integer', minimum: 0 },
    relations: { type: 'array', items: { type: 'string' } },
  },
} as const;

const ruleSchema = {
  type: 'object',
  additionalProperties: false,
  oneOf: [{ required: ['type'] }, { required: ['field'] }, { required: ['relation'] }],
  properties: {
    type: { type: 'string', pattern: NAME },
    field: { type: 'string', minLength: 1 },
    relation: { type: 'string', minLength: 1 },
    is: { type: ['string', 'number', 'boolean'] },
    contains: { type: 'string', minLength: 1 },
    not: { type: 'boolean' },
  },
} as const;

const OLD_FORMAT = ['relations', 'depth', 'referenceDepth', 'referenceChildren'] as const;

export const viewDefinitionSchema = {
  $id: 'https://foligraph.com/schemas/view-definition.json',
  title: 'View definition',
  type: 'object',
  required: ['name', 'root'],
  additionalProperties: false,
  // Steps, or the older flat list of relations; not both.
  if: { anyOf: [{ required: ['follow'] }, { required: ['where'] }] },
  then: { required: ['follow'], properties: Object.fromEntries(OLD_FORMAT.map((k) => [k, false])) },
  else: { required: ['relations', 'depth'] },
  $defs: {
    step: {
      type: 'object',
      required: ['relation'],
      additionalProperties: false,
      properties: {
        relation: { type: 'string', minLength: 1 },
        deep: { const: true },
        where: { type: 'array', items: ruleSchema },
        fields: { type: 'array', items: { type: 'string' } },
        follow: { type: 'array', items: { $ref: '#/$defs/step' } },
      },
    },
  },
  properties: {
    $schema: { type: 'string' },
    name: { type: 'string', pattern: NAME },
    title: { type: 'string' },
    description: { type: 'string' },
    where: { type: 'array', items: ruleSchema },
    follow: { type: 'array', items: { $ref: '#/$defs/step' } },
    root: {
      oneOf: [
        {
          type: 'object',
          required: ['entry'],
          additionalProperties: false,
          properties: { entry: { type: 'string', minLength: 1 } },
        },
        {
          type: 'object',
          required: ['type'],
          additionalProperties: false,
          properties: { type: { type: 'string', pattern: NAME } },
        },
      ],
    },
    relations: { type: 'array', items: { type: 'string' } },
    depth: { type: 'integer', minimum: 0, maximum: 32 },
    referenceDepth: { type: 'integer', minimum: 0, maximum: 8 },
    referenceChildren: {
      oneOf: [
        { type: 'integer', minimum: 0, maximum: 32 },
        { type: 'object', additionalProperties: { type: 'integer', minimum: 0, maximum: 32 } },
      ],
    },
    fields: { type: 'array', items: { type: 'string' } },
    variants: { type: 'object', additionalProperties: variantSchema },
    fragments: {
      type: 'array',
      items: {
        oneOf: [
          {
            type: 'object',
            required: ['by'],
            additionalProperties: false,
            properties: { by: { const: 'subtree' } },
          },
          {
            type: 'object',
            required: ['by'],
            additionalProperties: false,
            properties: { by: { const: 'depth' } },
          },
          {
            type: 'object',
            required: ['by', 'groups'],
            additionalProperties: false,
            properties: {
              by: { const: 'fields' },
              groups: {
                type: 'object',
                minProperties: 1,
                additionalProperties: { type: 'array', items: { type: 'string' }, minItems: 1 },
              },
            },
          },
        ],
      },
    },
  },
} as const;

export const metaSchema = {
  $id: 'https://foligraph.com/schemas/meta.json',
  title: 'Content entry metadata (meta.json)',
  type: 'object',
  required: ['type', 'fields'],
  additionalProperties: false,
  properties: {
    $schema: { type: 'string' },
    type: { type: 'string', pattern: NAME },
    order: { type: 'number' },
    basedOn: { type: 'string', minLength: 1, description: 'The path of the entry this one is based on: what is not said here comes from it' },
    abstract: { type: 'boolean', description: 'A prototype: a pattern for the entries based on it, which applications do not get' },
    fields: { type: 'object' },
    relations: { type: 'object', additionalProperties: { type: 'array', items: edgeSchema } },
    overrides: {
      type: 'object',
      description: 'By relation: what becomes of the targets that come from the base',
      additionalProperties: {
        type: 'object',
        additionalProperties: false,
        properties: {
          hide: { type: 'array', items: { type: 'string' }, description: 'Targets of the base left out here' },
          replace: { type: 'object', additionalProperties: { type: 'string' }, description: 'A target of the base → the own target in its place' },
          after: { type: 'object', additionalProperties: { type: 'string' }, description: 'An own target → the target of the base it stands after ("" = before the first)' },
        },
      },
    },
    locked: {
      type: 'object',
      description: 'What the entries based on this one may not change',
      additionalProperties: false,
      properties: {
        fields: { type: 'array', items: { type: 'string' } },
        relations: { type: 'object', additionalProperties: { type: 'array', items: { type: 'string' } } },
      },
    },
  },
} as const;

export const configSchema = {
  $id: 'https://foligraph.com/schemas/config.json',
  title: 'Foligraph repository configuration (foligraph.config.json)',
  type: 'object',
  additionalProperties: false,
  properties: {
    $schema: { type: 'string' },
    contentDir: { type: 'string' },
    typesDir: { type: 'string' },
    relationsDir: { type: 'string' },
    viewsDir: { type: 'string' },
    branchPrefix: { type: 'string' },
    mainBranch: { type: 'string', minLength: 1 },
    assets: {
      type: 'object',
      additionalProperties: false,
      properties: {
        store: { type: 'string' },
        gracePeriodDays: { type: 'number', minimum: 0 },
      },
    },
    publish: {
      type: 'object',
      additionalProperties: false,
      properties: {
        target: { type: 'string' },
        preview: { type: 'boolean' },
      },
    },
  },
} as const;
