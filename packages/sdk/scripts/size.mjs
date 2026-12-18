// Fitness function "SDK size budget": the bundled SDK, minified and gzipped, is at most 10 kB.
import { build } from 'esbuild';
import { gzipSync } from 'node:zlib';

const LIMIT = 10 * 1024;
const out = await build({
  entryPoints: [new URL('../src/index.ts', import.meta.url).pathname],
  bundle: true,
  minify: true,
  format: 'esm',
  platform: 'browser',
  write: false,
});
const bytes = gzipSync(out.outputFiles[0].contents, { level: 9 }).length;
console.log(`sdk.bundle.size{compression=gzip,minified=true} = ${bytes} B (limit ${LIMIT} B)`);
if (bytes > LIMIT) {
  console.error('SDK size budget exceeded');
  process.exit(1);
}
