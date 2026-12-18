#!/usr/bin/env node
/**
 * Dev-only: writes public/demo-snapshot.json, the text files of a working copy
 * (default: fixtures/acme-content) as { "<repo-relative path>": "<text>" }.
 * With NEXT_PUBLIC_FOLIGRAPH_DEMO=1 the Studio loads it into core's MemoryFileSystem,
 * so the screens can be exercised without the Studio helper.
 *
 *   node scripts/snapshot.mjs [working-copy-dir]
 */
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, relative, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = process.argv[2] ?? join(here, '../../../fixtures/acme-content');
const out = join(here, '../public/demo-snapshot.json');
const TEXT = /\.(json|md|txt|ya?ml|svg)$/i;

const files = {};
async function walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name === '.git' || e.name === 'node_modules') continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) await walk(p);
    else if (e.isFile() && TEXT.test(e.name)) files[relative(root, p).split(sep).join('/')] = await readFile(p, 'utf8');
  }
}
await walk(root);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(files));
console.log(`demo snapshot: ${Object.keys(files).length} files from ${root} -> ${relative(process.cwd(), out)}`);
