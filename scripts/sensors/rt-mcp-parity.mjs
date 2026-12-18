// Fitness function "MCP and Studio parity": the operations the Studio offers on content, the metamodel, view
// definitions and changes, read from the code, against the MCP tools (packages/mcp-server/src/tools.ts):
//   - the Studio's edits: every function exported by apps/studio/lib/studio/edits.ts (each writes the working copy);
//   - the Studio helper's API routes (packages/studio-helper/src/server.ts) on changes, review requests and assets.
// The table below says which MCP tools do each one; an operation it does not list, or whose tools are not in
// tools.ts, is missing. Reads and checks that only help the Studio decide (no operation) are listed as such, and the
// helper's /api/fs routes are the transport the edits are written through (covered by the edits).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { writeMetrics, ROOT } from './lib.mjs';

const NOT_AN_OPERATION = new Set(['goneWith', 'deletionOf', 'sharers', 'bases', 'locks', 'differing', 'newErrors', 'alsoFollows', 'fitView']);
/** Studio edit → MCP tools that do it ([] = none). */
const EDITS = {
  setField: ['update_entry'],
  setBody: ['update_entry'],
  link: ['set_edges'],
  unlink: ['set_edges'],
  placeLink: ['set_edges'],
  setEdgeProp: ['set_edges'],
  placeChild: ['set_child_order'], // the order of child entries (meta.json "order")
  createEntry: ['create_entry'],
  deleteAll: ['delete_entry'],
  deleteEntries: ['delete_entry'],
  moveTo: ['move_entry'], // rename or move an entry's folder with every link and view naming it
  takeOut: ['move_entry', 'set_edges'], // moves the entry out of its folder; the one it belonged to keeps it as a part
  share: ['move_entry', 'set_edges'], // moves the entry out of its folder and links it
  giveTo: ['move_entry', 'set_edges'], // moves the entry into its owner's folder, the link to it dropped
  backTo: ['update_entry'], // unset / overrides
  replaceWith: ['update_entry'], // overrides.replace
  onlyHere: ['create_entry', 'update_entry'], // a new entry based on the part, put in its place
  setBase: ['update_entry'], // basedOn
  setPrototype: ['update_entry', 'move_entry'], // abstract, then moved out of the entry it belonged to
  setLock: ['update_entry'], // locked
  writeModel: ['write_content_type', 'delete_content_type', 'write_relation_type', 'delete_relation_type', 'plan_migration', 'apply_migration'],
  saveView: ['write_view'],
  removeView: ['delete_view'],
};
/** Helper route (method and path pattern as in server.ts) → MCP tools; "fs" = the transport of the edits. */
const ROUTES = {
  'GET ^\\/api\\/session$': ['get_session'],
  'GET ^\\/api\\/fs\\/list$': 'fs',
  'GET ^\\/api\\/fs\\/read$': 'fs',
  'GET ^\\/api\\/fs\\/snapshot$': 'fs',
  'GET ^\\/api\\/fs\\/exists$': 'fs',
  'PUT ^\\/api\\/fs\\/write$': 'fs',
  'POST ^\\/api\\/fs\\/mkdir$': 'fs',
  'DELETE ^\\/api\\/fs\\/remove$': 'fs',
  'GET ^\\/api\\/changes$': ['list_changes'],
  'POST ^\\/api\\/changes$': ['start_change'],
  'POST ^\\/api\\/changes\\/checkout$': ['checkout_branch'],
  'POST ^\\/api\\/commit$': ['commit_changes'],
  'POST ^\\/api\\/changes\\/([^/]+)\\/submit$': ['submit_change'],
  'GET ^\\/api\\/changes\\/([^/]+)\\/review$': ['get_review_request'],
  'POST ^\\/api\\/changes\\/([^/]+)\\/merge$': ['merge_change'],
  'POST ^\\/api\\/changes\\/([^/]+)\\/discard$': ['discard_change'],
  'POST ^\\/api\\/changes\\/([^/]+)\\/reopen$': ['reopen_change'],
  'POST ^\\/api\\/changes\\/([^/]+)\\/update$': ['update_change'],
  'GET ^\\/api\\/changes\\/([^/]+)\\/files$': ['read_change_files'], // a change's files and those it began from (the Studio's comparison)
  'GET ^\\/api\\/changes\\/([^/]+)\\/conflicts$': ['list_conflicts'],
  'POST ^\\/api\\/changes\\/([^/]+)\\/resolve$': ['resolve_conflicts'],
  'GET ^\\/api\\/assets\\/([^/]+)$': 'out', // shows a stored picture: not an operation on content, the metamodel, views or changes
  'POST ^\\/api\\/assets$': ['upload_asset'],
};

const measurements = [];
try {
  const tools = new Set([...readFileSync(resolve(ROOT, 'packages/mcp-server/src/tools.ts'), 'utf8').matchAll(/^  ([a-z_]+): tool\(/gm)].map((m) => m[1]));
  const edits = [...readFileSync(resolve(ROOT, 'apps/studio/lib/studio/edits.ts'), 'utf8').matchAll(/^export (?:async )?(?:function|const) ([A-Za-z]+)/gm)]
    .map((m) => m[1])
    .filter((n) => !NOT_AN_OPERATION.has(n));
  const server = readFileSync(resolve(ROOT, 'packages/studio-helper/src/server.ts'), 'utf8');
  const routes = [...server.matchAll(/method: '([A-Z]+)',\s*pattern: \/(.*?)\/,/gs)].map((m) => `${m[1]} ${m[2]}`);
  const missing = [];
  const covered = (list) => Array.isArray(list) && list.length > 0 && list.every((t) => tools.has(t));
  for (const e of edits) if (!covered(EDITS[e])) missing.push(`Studio edit ${e}${EDITS[e] ? '' : ' (not in the table)'}`);
  let operations = edits.length;
  for (const r of routes) {
    if (ROUTES[r] === 'fs' || ROUTES[r] === 'out') continue;
    operations++;
    if (!covered(ROUTES[r])) missing.push(`helper route ${r}${ROUTES[r] ? '' : ' (not in the table)'}`);
  }
  for (const m of missing) console.error(`no MCP tool: ${m}`);
  measurements.push(
    { metric: 'mcp.operations.missing_vs_studio', value: missing.length },
    { metric: 'mcp.operations.studio', value: operations },
    { metric: 'mcp.tools', value: tools.size },
  );
} catch (e) {
  console.error(`rt-mcp-parity: ${e.stack}`);
}
writeMetrics('rt-mcp-parity', measurements);
