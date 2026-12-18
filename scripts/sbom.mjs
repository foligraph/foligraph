#!/usr/bin/env node
/**
 * The CycloneDX 1.5 SBOM of a package of the workspace: the package itself and every package it installs with
 * (its production dependencies, through the workspace packages it uses), with versions, purls, licences and the
 * dependency graph, from `pnpm list --prod --json --depth Infinity`. The release workflow keeps one per package and
 * version with its GitHub release (scripts/pack.mjs), so that "which released versions contain X?" is answered
 * from the SBOMs alone (affectedReleases).
 *
 * node scripts/sbom.mjs <package name>   prints the SBOM.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export const purl = (name, version) => `pkg:npm/${name.startsWith('@') ? `%40${name.slice(1)}` : name}@${version}`;

function licenseAt(path) {
  const file = path && join(path, 'package.json');
  if (!file || !existsSync(file)) return undefined;
  const l = JSON.parse(readFileSync(file, 'utf8')).license;
  return typeof l === 'string' ? l : l?.type;
}

/**
 * The SBOM of one `pnpm list --json` tree ({ name, version, dependencies: { <name>: { version, path, dependencies } } });
 * workspace packages, listed as "link:…", take the version of their own package.json.
 */
export function toCycloneDx(tree, { timestamp = new Date().toISOString(), license = licenseAt } = {}) {
  const components = new Map();
  const graph = new Map();
  const versionOf = (name, node) => (String(node.version).startsWith('link:') ? JSON.parse(readFileSync(join(node.path, 'package.json'), 'utf8')).version : node.version);
  const walk = (name, node) => {
    const ref = purl(name, versionOf(name, node));
    if (!graph.has(ref)) graph.set(ref, new Set());
    for (const [dep, child] of Object.entries(node.dependencies ?? {})) {
      const childRef = purl(dep, versionOf(dep, child));
      graph.get(ref).add(childRef);
      if (!components.has(childRef)) {
        const lic = license(child.path);
        components.set(childRef, {
          type: 'library',
          'bom-ref': childRef,
          name: dep,
          version: versionOf(dep, child),
          purl: childRef,
          ...(lic ? { licenses: [{ expression: lic }] } : {}),
        });
        walk(dep, child);
      }
    }
  };
  walk(tree.name, tree);
  const root = purl(tree.name, tree.version);
  return {
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    version: 1,
    metadata: {
      timestamp,
      tools: { components: [{ type: 'application', name: 'scripts/sbom.mjs (Foligraph)' }] },
      component: { type: 'library', 'bom-ref': root, name: tree.name, version: tree.version, purl: root },
    },
    components: [...components.values()].sort((a, b) => a['bom-ref'].localeCompare(b['bom-ref'])),
    dependencies: [...graph.entries()].map(([ref, deps]) => ({ ref, dependsOn: [...deps].sort() })).sort((a, b) => a.ref.localeCompare(b.ref)),
  };
}

/** The SBOM of the workspace package `name`. */
export function sbomOf(name, root = ROOT) {
  const out = execFileSync('pnpm', ['--filter', name, 'list', '--prod', '--json', '--depth', 'Infinity'], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 });
  const [tree] = JSON.parse(out);
  if (!tree) throw new Error(`${name} is not a package of the workspace`);
  return toCycloneDx(tree);
}

/**
 * The released versions whose SBOM holds a component `name` at a version `affected` says is vulnerable:
 * [{ package, version, component }], from SBOMs as sbomOf writes them.
 */
export function affectedReleases(sboms, name, affected) {
  return sboms.flatMap((bom) =>
    bom.components
      .filter((c) => c.name === name && affected(c.version))
      .map((c) => ({ package: bom.metadata.component.name, version: bom.metadata.component.version, component: `${c.name}@${c.version}` })),
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const name = process.argv[2];
  if (!name) throw new Error('usage: node scripts/sbom.mjs <package name>');
  console.log(JSON.stringify(sbomOf(name), null, 2));
}
