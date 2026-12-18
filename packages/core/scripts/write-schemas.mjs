// Writes the JSON Schemas to schemas/*.json for "$schema" references in content repositories.
import { mkdirSync, writeFileSync } from 'node:fs';
import * as s from '../dist/schemas.js';

mkdirSync(new URL('../schemas/', import.meta.url), { recursive: true });
const out = {
  'content-type.json': s.contentTypeSchema,
  'relation-type.json': s.relationTypeSchema,
  'view-definition.json': s.viewDefinitionSchema,
  'meta.json': s.metaSchema,
  'config.json': s.configSchema,
};
for (const [name, schema] of Object.entries(out)) {
  writeFileSync(new URL(`../schemas/${name}`, import.meta.url), JSON.stringify({ $schema: 'http://json-schema.org/draft-07/schema#', ...schema }, null, 2) + '\n');
}
