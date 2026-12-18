import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error a plain ES module of the repository's scripts
import { checkTarballs, tarballProblems } from '../check-tarballs.mjs';
// @ts-expect-error a plain ES module of the repository's scripts
import { affectedReleases, sbomOf, toCycloneDx } from '../sbom.mjs';
// @ts-expect-error a plain ES module of the repository's scripts
import { judgeAudit } from '../audit.mjs';
// @ts-expect-error a plain ES module of the repository's scripts
import { allows, judgeLicenses, listLicenses, readPolicy } from '../licenses.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const DAY = 86_400_000;

describe('the tarballs hold only what is meant to ship (scripts/check-tarballs.mjs)', () => {
  it('finds a stray source file, a test, an install script and a folder other than dist in a tarball, naming each', () => {
    const manifest = { name: '@ws/pkg', files: ['dist', 'src'], scripts: { postinstall: 'node setup.js' }, bin: { pkg: './dist/bin.js' } };
    expect(tarballProblems(manifest, ['package.json', 'README.md', 'dist/index.js', 'src/index.ts', 'test/pkg.test.ts'])).toEqual([
      '@ws/pkg: "files" names src, which is not dist or schemas',
      '@ws/pkg: runs a script when installed (postinstall)',
      '@ws/pkg: ships src/index.ts',
      '@ws/pkg: ships test/pkg.test.ts',
      '@ws/pkg: declares the command ./dist/bin.js, which is not in the tarball',
    ]);
    expect(tarballProblems({ name: '@ws/ok', files: ['dist'] }, ['package.json', 'dist/index.js'])).toEqual([]);
  });

  it('packs every published Foligraph package with its build output and schemas only, and no install script', () => {
    const tarballs = checkTarballs(ROOT);
    expect(tarballs.map((t: { name: string }) => t.name).sort()).toEqual([
      '@foligraph/cli',
      '@foligraph/core',
      '@foligraph/mcp-server',
      '@foligraph/sdk',
      '@foligraph/studio-helper',
    ]);
    for (const t of tarballs) {
      expect(t.problems).toEqual([]);
      expect(t.files.every((f: string) => /^(dist|schemas)\//.test(f) || /^(package\.json|README\.md|CHANGELOG\.md|LICENSE)$/.test(f))).toBe(true);
    }
  }, 60_000);
});

describe('the SBOM of every released version (scripts/sbom.mjs)', () => {
  /** The SBOM of core at a version, built with the ajv given. */
  const bom = (version: string, ajv: string) =>
    toCycloneDx(
      { name: '@foligraph/core', version, dependencies: { ajv: { version: ajv, dependencies: { 'fast-uri': { version: '3.1.0' } } } } },
      { timestamp: '2026-12-18T00:00:00.000Z', license: () => 'MIT' },
    );

  it('writes CycloneDX 1.5 with every installed package, its purl and licence, and the dependency graph', () => {
    const b = bom('0.2.0', '8.20.0');
    expect(b).toMatchObject({ bomFormat: 'CycloneDX', specVersion: '1.5', metadata: { component: { name: '@foligraph/core', version: '0.2.0', purl: 'pkg:npm/%40foligraph/core@0.2.0' } } });
    expect(b.components.map((c: { purl: string }) => c.purl)).toEqual(['pkg:npm/ajv@8.20.0', 'pkg:npm/fast-uri@3.1.0']);
    expect(b.components[0].licenses).toEqual([{ expression: 'MIT' }]);
    expect(b.dependencies).toContainEqual({ ref: 'pkg:npm/%40foligraph/core@0.2.0', dependsOn: ['pkg:npm/ajv@8.20.0'] });
  });

  it('lists the released versions an advisory reaches from their SBOMs alone', () => {
    const sboms = [bom('0.1.0', '8.17.1'), bom('0.2.0', '8.20.0'), bom('0.3.0', '8.21.0')];
    const below = (v: string) => v.split('.').map(Number).reduce((a, n, i) => a || (n !== [8, 21, 0][i] ? (n < [8, 21, 0][i] ? 1 : -1) : 0), 0) === 1;
    expect(affectedReleases(sboms, 'ajv', below)).toEqual([
      { package: '@foligraph/core', version: '0.1.0', component: 'ajv@8.17.1' },
      { package: '@foligraph/core', version: '0.2.0', component: 'ajv@8.20.0' },
    ]);
  });

  it('describes a package of this repository with the workspace packages and libraries it installs', () => {
    const b = sbomOf('@foligraph/cli', ROOT);
    const names = b.components.map((c: { name: string }) => c.name);
    expect(names).toEqual(expect.arrayContaining(['@foligraph/core', '@foligraph/studio-helper', 'ajv', '@aws-sdk/client-s3']));
    expect(names).not.toContain('vitest');
    expect(b.components.find((c: { name: string }) => c.name === '@foligraph/core').version).toBe(b.metadata.component.version);
  }, 60_000);
});

describe('vulnerable dependencies blocked (scripts/audit.mjs)', () => {
  const now = Date.parse('2026-12-18T12:00:00Z');
  const advisory = (id: string, module_name: string, severity: string, patched_versions: string, ageDays: number) => ({
    github_advisory_id: id,
    module_name,
    severity,
    patched_versions,
    created: new Date(now - ageDays * DAY).toISOString(),
    findings: [{ version: '1.0.0', paths: [`packages/cli > ${module_name}`] }],
  });

  it('blocks a critical advisory with a fixed version, and only warns of a low one or one without a fix', () => {
    const r = judgeAudit(
      {
        advisories: {
          1: advisory('GHSA-crit', 'lib-a', 'critical', '>=1.0.1', 1),
          2: advisory('GHSA-low', 'lib-b', 'low', '>=1.0.1', 1),
          3: advisory('GHSA-nofix', 'lib-c', 'high', '<0.0.0', 1),
        },
      },
      { now },
    );
    expect(r.blocking.map((f: { id: string }) => f.id)).toEqual(['GHSA-crit']);
    expect(r.warnings.map((f: { id: string }) => f.id)).toEqual(['GHSA-low', 'GHSA-nofix']);
    expect(r.counts).toMatchObject({ critical: 1, high: 1, low: 1 });
  });

  it('counts a critical advisory open 8 days and a high one open 31 days as past their deadline, not younger ones', () => {
    const r = judgeAudit(
      {
        advisories: {
          1: advisory('GHSA-c8', 'a', 'critical', '>=2.0.0', 8),
          2: advisory('GHSA-c6', 'b', 'critical', '>=2.0.0', 6),
          3: advisory('GHSA-h31', 'c', 'high', '<0.0.0', 31),
          4: advisory('GHSA-h29', 'd', 'high', '>=2.0.0', 29),
        },
      },
      { now },
    );
    expect(r.overdue.map((f: { id: string }) => f.id)).toEqual(['GHSA-c8', 'GHSA-h31']);
  });

  it('takes an advisory with a reviewed not-affected statement out of the blocking and overdue ones', () => {
    const report = { advisories: { 1: advisory('GHSA-crit', 'lib-a', 'critical', '>=1.0.1', 30) } };
    const r = judgeAudit(report, { now, statements: [{ advisory: 'GHSA-crit', package: 'lib-a', reason: 'not reachable', reviewedBy: 'x', date: '2026-12-18' }] });
    expect(r.blocking).toEqual([]);
    expect(r.overdue).toEqual([]);
    expect(r.stated.map((f: { id: string }) => f.id)).toEqual(['GHSA-crit']);
  });
});

describe('open-source licences (scripts/licenses.mjs)', () => {
  it('allows the permissive licences and an OR that offers one, and refuses a copyleft one', () => {
    const allowed = readPolicy(ROOT).allowed;
    expect(allows('MIT', allowed)).toBe(true);
    expect(allows('(MIT OR CC0-1.0)', allowed)).toBe(true);
    expect(allows('(GPL-3.0-only OR Apache-2.0)', allowed)).toBe(true);
    expect(allows('MIT AND GPL-3.0-only', allowed)).toBe(false);
    expect(allows('GPL-3.0-only', allowed)).toBe(false);
    expect(allows('', allowed)).toBe(false);
  });

  it('reports a GPL dependency as a violation and lets a recorded exception through with its reason', () => {
    const r = judgeLicenses(
      {
        MIT: [{ name: 'a', versions: ['1.0.0'] }],
        'GPL-3.0-only': [{ name: 'copyleft', versions: ['2.0.0'] }],
        'LGPL-3.0-or-later': [{ name: '@img/sharp-libvips-linux-x64', versions: ['1.3.5'] }],
      },
      readPolicy(ROOT),
    );
    expect(r.violations).toEqual([{ name: 'copyleft', versions: ['2.0.0'], license: 'GPL-3.0-only' }]);
    expect(r.excepted.map((x: { name: string }) => x.name)).toEqual(['@img/sharp-libvips-linux-x64']);
  });

  it('finds no licence violation among the production dependencies of this repository', () => {
    const r = judgeLicenses(listLicenses(ROOT), readPolicy(ROOT));
    expect(r.packages).toBeGreaterThan(50);
    expect(r.violations).toEqual([]);
  }, 60_000);
});
