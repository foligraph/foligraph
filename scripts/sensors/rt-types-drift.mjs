// Fitness function "Client types in sync": for each fixture, `foligraph types` (packages/cli/dist) writes the types
// of its commit, the core (packages/core/dist) plans its Publication, and the root TypeScript compiler (strict)
// checks one probe file per view variant that assigns the published document to Views[<view>]["document"] and the
// variant's name to Views[<view>]["variants"]. types.drift counts the probes that do not compile, plus the content
// types (not abstract), relation types and views of the model that the generated file does not name.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { writeMetrics, ROOT } from './lib.mjs';
import { CLI_BIN, FIXTURES, dist, fixtureDir, plannedFiles, removeDir, tempDir } from './lib-rt.mjs';

const TSC = resolve(ROOT, 'node_modules/typescript/bin/tsc');
const measurements = [];
try {
  const core = await dist('core');
  const { NodeFileSystem } = await dist('core', 'node.js');
  let total = 0;
  for (const name of FIXTURES) {
    const dir = tempDir('types');
    try {
      const types = execFileSync('node', [CLI_BIN, 'types', '--root', fixtureDir(name)], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      writeFileSync(join(dir, 'types.ts'), types);
      const repo = await core.readRepository(new NodeFileSystem(fixtureDir(name)));
      let unnamed = 0;
      const union = (n) => new Set([...(new RegExp(`export type ${n} = ([^;]*);`).exec(types)?.[1] ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1]));
      const contentTypes = union('ContentTypeName');
      const relationTypes = union('RelationTypeName');
      // An abstract type has no entries: the generator leaves it out on purpose.
      for (const t of Object.values(repo.metamodel.types).filter((x) => !x.abstract).map((x) => x.name)) if (!contentTypes.has(t)) (unnamed++, console.error(`${name}: content type ${t} not in the types`));
      for (const r of Object.keys(repo.metamodel.relations ?? {})) if (!relationTypes.has(r)) (unnamed++, console.error(`${name}: relation type ${r} not in the types`));
      const { files, pointer } = await plannedFiles(name);
      const probes = [];
      for (const [view, entry] of Object.entries(pointer.views)) {
        if (!types.includes(`  ${JSON.stringify(view)}: { document:`)) (unnamed++, console.error(`${name}: view ${view} not in the types`));
        for (const [variant, key] of Object.entries(entry.variants)) {
          const file = `probe-${probes.length}.ts`;
          const doc = files.get(`main/${key}`);
          writeFileSync(
            join(dir, file),
            `import type { Views } from './types';\n` +
              `export const variant: Views[${JSON.stringify(view)}]['variants'] = ${JSON.stringify(variant)};\n` +
              `export const document: Views[${JSON.stringify(view)}]['document'] = ${doc};\n`,
          );
          probes.push({ file, view, variant });
        }
      }
      writeFileSync(
        join(dir, 'tsconfig.json'),
        JSON.stringify({ compilerOptions: { strict: true, noEmit: true, skipLibCheck: true, target: 'es2022', module: 'esnext', moduleResolution: 'bundler', types: [] }, files: ['types.ts', ...probes.map((p) => p.file)] }),
      );
      let out = '';
      try {
        execFileSync('node', [TSC, '-p', join(dir, 'tsconfig.json')], { cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
      } catch (e) {
        out = `${e.stdout ?? ''}${e.stderr ?? ''}`;
      }
      const failing = new Set([...out.matchAll(/^(probe-\d+\.ts|types\.ts)\(/gm)].map((m) => m[1]));
      for (const p of probes.filter((p) => failing.has(p.file))) console.error(`${name}: view ${p.view} variant ${p.variant} does not fit its type`);
      if (failing.has('types.ts')) console.error(`${name}: the generated types do not compile\n${out.slice(0, 2000)}`);
      const drift = [...failing].length + unnamed;
      total += drift;
      measurements.push({ metric: 'types.drift', value: drift, labels: { fixture: name } }, { metric: 'types.probes', value: probes.length, labels: { fixture: name } });
    } finally {
      removeDir(dir);
    }
  }
  measurements.push({ metric: 'types.drift', value: total });
} catch (e) {
  console.error(`rt-types-drift: ${e.stack}`);
}
writeMetrics('rt-types-drift', measurements);
