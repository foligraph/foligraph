import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error a plain ES module of the repository's scripts
import { checkBoundaries, importsOf } from '../check-boundaries.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

interface Pkg {
  deps?: string[];
  exports?: string[];
  files: Record<string, string>;
}

/** A pnpm workspace in a temporary folder with packages/<name> for each package given. */
function workspace(packages: Record<string, Pkg>): string {
  const root = mkdtempSync(join(tmpdir(), 'foligraph-boundaries-'));
  dirs.push(root);
  writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages:\n  - packages/*\n');
  for (const [name, p] of Object.entries(packages)) {
    const manifest: Record<string, unknown> = {
      name: `@ws/${name}`,
      version: '0.1.0',
      dependencies: Object.fromEntries((p.deps ?? []).map((d) => [`@ws/${d}`, 'workspace:*'])),
    };
    if (p.exports) manifest.exports = Object.fromEntries(p.exports.map((e) => [e, `./dist/${e === '.' ? 'index' : e.slice(2)}.js`]));
    const dir = join(root, 'packages', name);
    mkdirSync(join(dir, 'src'), { recursive: true });
    writeFileSync(join(dir, 'package.json'), JSON.stringify(manifest));
    for (const [file, code] of Object.entries(p.files)) {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      writeFileSync(join(dir, file), code);
    }
  }
  return root;
}

describe('the part boundaries (scripts/check-boundaries.mjs)', () => {
  it('reports a package imported without being declared in package.json, naming both packages', () => {
    const root = workspace({
      catalog: { exports: ['.'], files: { 'src/index.ts': 'export const items = [];\n' } },
      billing: { exports: ['.'], files: { 'src/index.ts': 'export const total = 0;\n' } },
      ordering: {
        deps: ['catalog'],
        files: { 'src/index.ts': "import { items } from '@ws/catalog';\nimport { total } from '@ws/billing';\nexport const n = items.length + total;\n" },
      },
    });
    const r = checkBoundaries(root);
    expect(r.undeclared).toEqual([{ file: 'packages/ordering/src/index.ts', part: '@ws/ordering', target: '@ws/billing', specifier: '@ws/billing' }]);
    expect(r.deepImports).toEqual([]);
    expect(r.cycles).toEqual([]);
  });

  it('reports an import of a file that is not an entry point, and a relative path into another package', () => {
    const root = workspace({
      core: { exports: ['.', './node'], files: { 'src/index.ts': 'export const a = 1;\n', 'src/internal.ts': 'export const b = 2;\n' } },
      cli: {
        deps: ['core'],
        files: {
          'src/index.ts': "import { a } from '@ws/core';\nimport { b } from '@ws/core/internal';\nexport const c = a + b;\n",
          'test/cli.test.ts': "import { b } from '../../core/src/internal.js';\nimport { n } from '@ws/core/node';\nexport { b, n };\n",
        },
      },
    });
    const r = checkBoundaries(root);
    expect(r.deepImports.map((v: { file: string; specifier: string }) => `${v.file} ${v.specifier}`)).toEqual([
      'packages/cli/src/index.ts @ws/core/internal',
      'packages/cli/test/cli.test.ts ../../core/src/internal.js',
    ]);
    expect(r.undeclared).toEqual([]);
  });

  it('reports a cycle between packages with every package on it, and none once one side is removed', () => {
    const files = { 'src/index.ts': 'export {};\n' };
    const cyclic = checkBoundaries(workspace({ a: { deps: ['b'], files }, b: { deps: ['c'], files }, c: { deps: ['a'], files } }));
    expect(cyclic.cycles).toEqual([['@ws/a', '@ws/b', '@ws/c']]);
    const acyclic = checkBoundaries(workspace({ a: { deps: ['b'], files }, b: { deps: ['c'], files }, c: { files } }));
    expect(acyclic.cycles).toEqual([]);
  });

  it('reads the imports of the code, not module names written in strings or comments', () => {
    const code = "import a from 'x';\nexport { b } from './b';\nconst c = await import('y');\nconst s = `import z from 'z'`;\n// import q from 'q'\n";
    expect(importsOf(code)).toEqual(['x', './b', 'y']);
  });

  it('finds no undeclared dependency, no deep import and no cycle among the packages of this repository', () => {
    const r = checkBoundaries(ROOT);
    expect(r.parts).toEqual(
      expect.arrayContaining(['@foligraph/core', '@foligraph/cli', '@foligraph/sdk', '@foligraph/studio-helper', '@foligraph/mcp-server', '@foligraph/studio', '@foligraph/website']),
    );
    expect(r.undeclared).toEqual([]);
    expect(r.deepImports).toEqual([]);
    expect(r.cycles).toEqual([]);
  });
});
