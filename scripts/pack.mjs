#!/usr/bin/env node
/**
 * Packs each package of the workspace that is not private once (pnpm pack, which writes the versions of the
 * workspace packages it depends on in place of workspace:*), dependencies first, with its CycloneDX SBOM, into a
 * folder, and lists them in <folder>/release.json: [{ name, version, tarball, sbom, tag }] in the order to publish.
 * The release workflow publishes these very tarballs (ADR "Pipeline as code, packed once, published as packed").
 *
 * node scripts/pack.mjs <folder>
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { workspaceParts } from './check-boundaries.mjs';
import { sbomOf } from './sbom.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** The packages that are published, each after the workspace packages it depends on. */
export function publishOrder(parts) {
  const published = parts.filter((p) => !p.manifest.private);
  const names = new Set(published.map((p) => p.name));
  const order = [];
  const visit = (p, path = []) => {
    if (order.includes(p)) return;
    if (path.includes(p.name)) throw new Error(`a cycle: ${[...path, p.name].join(' -> ')}`);
    for (const dep of Object.keys(p.manifest.dependencies ?? {}))
      if (names.has(dep)) visit(published.find((q) => q.name === dep), [...path, p.name]);
    order.push(p);
  };
  for (const p of [...published].sort((a, b) => a.name.localeCompare(b.name))) visit(p);
  return order;
}

/** The tag release-please gives a package's release: <component>-v<version>, the component being its folder name. */
export const tagOf = (part) => `${part.dir.split('/').pop()}-v${part.manifest.version}`;

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(process.argv[2] ?? 'release-artifacts');
  mkdirSync(out, { recursive: true });
  const release = [];
  for (const part of publishOrder(workspaceParts(ROOT))) {
    const before = new Set(readdirSync(out));
    execFileSync('pnpm', ['pack', '--pack-destination', out], { cwd: join(ROOT, part.dir), stdio: 'inherit' });
    const tarball = readdirSync(out).find((f) => f.endsWith('.tgz') && !before.has(f));
    const sbom = `${tarball.replace(/\.tgz$/, '')}.cdx.json`;
    writeFileSync(join(out, sbom), JSON.stringify(sbomOf(part.name, ROOT), null, 2) + '\n');
    release.push({ name: part.name, version: part.manifest.version, tarball, sbom, tag: tagOf(part) });
  }
  writeFileSync(join(out, 'release.json'), JSON.stringify(release, null, 2) + '\n');
  console.log(release.map((r) => `${r.tarball} (${r.sbom}, ${r.tag})`).join('\n'));
}
