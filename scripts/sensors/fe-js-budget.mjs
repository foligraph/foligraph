// Fitness function "JavaScript within budget": the JavaScript each exported page of a front end loads on its
// first view (apps/<app>/out, the static export), gzipped at level 9 as a static host sends it, in B:
//   fe.js.first_load{app,page} and, the heaviest page of each app, fe.js.first_load.max{app}.
// The apps are built first ("pnpm --filter @foligraph/<app> build"); an app without out/ is built here.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { APPS, appsOf, firstLoadBytes } from './fe-lib.mjs';
import { context, writeMetrics, ROOT } from './lib.mjs';

const measurements = [];
for (const app of appsOf(context())) {
  try {
    const out = resolve(ROOT, APPS[app].dir, 'out');
    if (!existsSync(resolve(out, 'index.html'))) execFileSync('pnpm', ['--filter', `@foligraph/${app}`, 'build'], { cwd: ROOT, stdio: 'ignore' });
    const pages = firstLoadBytes(out);
    for (const p of pages) measurements.push({ metric: 'fe.js.first_load', value: p.bytes, unit: 'B', labels: { app, page: p.page } });
    if (pages.length) measurements.push({ metric: 'fe.js.first_load.max', value: Math.max(...pages.map((p) => p.bytes)), unit: 'B', labels: { app } });
  } catch (e) {
    console.error(`fe-js-budget: ${app}: ${e.message}`);
  }
}
writeMetrics('fe-js-budget', measurements);
