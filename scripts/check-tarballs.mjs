#!/usr/bin/env node
/**
 * What Foligraph ships is the npm tarball of each package that is not private. Each holds only what is meant to
 * ship (ADR "Signed provenance verified on publish"): package.json, README.md, CHANGELOG.md, LICENSE and the
 * folders its "files" names, which may only be the build output (dist) and the JSON Schemas (schemas); nothing of
 * src, test or the tooling. No package runs a script when it is installed (preinstall, install, postinstall, prepare),
 * and every command it declares (bin) is in the tarball.
 *
 * node scripts/check-tarballs.mjs [root]   lists each tarball (npm pack --dry-run) and exits 1 on a problem.
 */
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { workspaceParts } from './check-boundaries.mjs';

export const SHIPPED_FOLDERS = ['dist', 'schemas'];
export const SHIPPED_FILES = /^(package\.json|README(\.md)?|CHANGELOG\.md|LICEN[CS]E(\.md|\.txt)?)$/i;
export const INSTALL_SCRIPTS = ['preinstall', 'install', 'postinstall', 'prepare'];

/** The files `npm pack` would put in the tarball of the package in dir. */
export function packedFiles(dir) {
  const out = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  return JSON.parse(out)[0].files.map((f) => f.path);
}

/** Every problem of one package: its manifest and the files of its tarball. */
export function tarballProblems(manifest, files) {
  const problems = [];
  const say = (m) => problems.push(`${manifest.name}: ${m}`);
  if (!Array.isArray(manifest.files)) say('has no "files": the whole folder would ship');
  for (const entry of manifest.files ?? []) if (!SHIPPED_FOLDERS.includes(entry.replace(/\/$/, ''))) say(`"files" names ${entry}, which is not ${SHIPPED_FOLDERS.join(' or ')}`);
  for (const s of INSTALL_SCRIPTS) if (manifest.scripts?.[s]) say(`runs a script when installed (${s})`);
  for (const f of files) {
    const top = f.split('/')[0];
    if (f.includes('/') ? !SHIPPED_FOLDERS.includes(top) : !SHIPPED_FILES.test(f)) say(`ships ${f}`);
  }
  const bins = typeof manifest.bin === 'string' ? [manifest.bin] : Object.values(manifest.bin ?? {});
  for (const b of bins) if (!files.includes(b.replace(/^\.\//, ''))) say(`declares the command ${b}, which is not in the tarball`);
  if (!files.some((f) => f.startsWith('dist/'))) say('ships no dist: build it first (pnpm build)');
  return problems;
}

/** The tarballs of the workspace at root: [{ name, version, files, problems }]. */
export function checkTarballs(root) {
  return workspaceParts(resolve(root))
    .filter((p) => !p.manifest.private)
    .map((p) => {
      const files = packedFiles(join(root, p.dir));
      return { name: p.name, version: p.manifest.version, files, problems: tarballProblems(p.manifest, files) };
    });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
  const all = checkTarballs(root);
  for (const t of all) console.log(`${t.name}@${t.version}: ${t.files.length} files (${[...new Set(t.files.map((f) => f.split('/')[0]))].join(', ')})`);
  const problems = all.flatMap((t) => t.problems);
  for (const p of problems) console.log(p);
  process.exit(problems.length ? 1 : 0);
}
