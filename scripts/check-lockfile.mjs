#!/usr/bin/env node
/**
 * The committed pnpm-lock.yaml matches every manifest of the workspace (the root and each package of
 * pnpm-workspace.yaml): each dependency of a package.json is in its importer with the same specifier, and the
 * importer lists nothing the manifest does not. It is the first thing pnpm install --frozen-lockfile checks,
 * read without installing anything, so that a drifted lockfile fails on the pull request that drifted it.
 *
 * node scripts/check-lockfile.mjs [root]   prints every difference and exits 1 when there is one.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { workspaceParts } from './check-boundaries.mjs';
import { parseYaml } from './lib/yaml.mjs';

const KINDS = ['dependencies', 'devDependencies', 'optionalDependencies'];

/** Every difference between the manifests and the lockfile of the workspace at root. */
export function lockfileProblems(root) {
  root = resolve(root);
  if (!existsSync(join(root, 'pnpm-lock.yaml'))) return ['there is no pnpm-lock.yaml beside the manifests'];
  const lock = parseYaml(readFileSync(join(root, 'pnpm-lock.yaml'), 'utf8'));
  const problems = [];
  const importers = lock.importers ?? {};
  const manifests = [{ dir: '.', manifest: JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) }, ...workspaceParts(root)];
  for (const { dir, manifest } of manifests) {
    const importer = importers[dir];
    const name = manifest.name ?? dir;
    if (!importer) {
      problems.push(`${dir} (${name}): not in pnpm-lock.yaml`);
      continue;
    }
    for (const kind of KINDS) {
      const wanted = manifest[kind] ?? {};
      const locked = importer[kind] ?? {};
      for (const [dep, spec] of Object.entries(wanted)) {
        if (!locked[dep]) problems.push(`${dir}: ${kind} ${dep}@${spec} is not in pnpm-lock.yaml`);
        else if (String(locked[dep].specifier) !== String(spec)) problems.push(`${dir}: ${kind} ${dep} is ${spec} in package.json and ${locked[dep].specifier} in pnpm-lock.yaml`);
      }
      for (const dep of Object.keys(locked)) if (!(dep in wanted)) problems.push(`${dir}: ${kind} ${dep} is in pnpm-lock.yaml, not in package.json`);
    }
  }
  const dirs = new Set(manifests.map((m) => m.dir));
  for (const dir of Object.keys(importers)) if (!dirs.has(dir)) problems.push(`${dir}: in pnpm-lock.yaml, not a package of the workspace`);
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
  const problems = lockfileProblems(root);
  for (const p of problems) console.log(p);
  console.log(problems.length ? `${problems.length} differences: run pnpm install and commit pnpm-lock.yaml` : 'pnpm-lock.yaml matches every package.json');
  process.exit(problems.length ? 1 : 0);
}
