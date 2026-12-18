// Fitness function "SDK size budget": the SDK as an application bundles it (esbuild, minified, ESM for
// the browser) and gzipped at level 9, in kB (1 kB = 1024 B).
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { writeMetrics, ROOT } from './lib.mjs';

const measurements = [];
try {
  const { build } = createRequire(resolve(ROOT, 'packages/sdk/package.json'))('esbuild');
  const out = await build({
    entryPoints: [resolve(ROOT, 'packages/sdk/src/index.ts')],
    bundle: true,
    minify: true,
    format: 'esm',
    platform: 'browser',
    write: false,
  });
  const minified = out.outputFiles[0].contents;
  const gzipped = gzipSync(minified, { level: 9 }).length;
  measurements.push(
    { metric: 'sdk.bundle.size', value: +(gzipped / 1024).toFixed(2), unit: 'kB', labels: { compression: 'gzip', minified: 'true' } },
    { metric: 'sdk.bundle.size', value: +(minified.length / 1024).toFixed(2), unit: 'kB', labels: { compression: 'none', minified: 'true' } },
  );
} catch (e) {
  console.error(`rt-sdk-size: ${e.message}`);
}
writeMetrics('rt-sdk-size', measurements);
