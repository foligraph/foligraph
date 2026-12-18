/**
 * Sensor repo-tests (ADR "A test pyramid"): runs the unit and integration tests once, with coverage
 * (npx vitest run --coverage, vitest.config.ts), and lists the end-to-end tests of every app with a Playwright
 * configuration (playwright test --list, which runs nothing).
 *   tests.vitest, tests.e2e, tests.total     tests of each layer
 *   tests.e2e.share (%)                       end-to-end tests among all tests
 *   tests.failed                              Vitest tests that failed (a test reaching past loopback fails)
 *   tests.duration (s)                        wall time of the whole Vitest run
 *   coverage.lines, coverage.branches, coverage.functions, coverage.statements (%)   over packages/*\/src
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, writeMetrics } from './lib.mjs';

const report = join(ROOT, 'reports/metrics/repo-tests-vitest.json');
const started = Date.now();
spawnSync(process.execPath, [join(ROOT, 'node_modules/vitest/vitest.mjs'), 'run', '--coverage', '--reporter=dot', '--reporter=json', `--outputFile.json=${report}`], {
  cwd: ROOT,
  stdio: ['ignore', 'inherit', 'inherit'],
  env: { ...process.env, CI: '1' },
});
const duration = (Date.now() - started) / 1000;

const measurements = [];
const vitest = existsSync(report) ? JSON.parse(readFileSync(report, 'utf8')) : null;

let e2e = 0;
for (const app of readdirSync(join(ROOT, 'apps'))) {
  if (!existsSync(join(ROOT, 'apps', app, 'playwright.config.ts'))) continue;
  const list = spawnSync('npx', ['--prefix', `apps/${app}`, 'playwright', 'test', '-c', `apps/${app}`, '--list', '--reporter=list'], { cwd: ROOT, encoding: 'utf8' });
  const m = `${list.stdout}`.match(/Total: (\d+) tests?/);
  const n = m ? Number(m[1]) : 0;
  e2e += n;
  measurements.push({ metric: 'tests.e2e', value: n, labels: { app } });
}

if (vitest) {
  const total = vitest.numTotalTests + e2e;
  measurements.push(
    { metric: 'tests.vitest', value: vitest.numTotalTests },
    { metric: 'tests.e2e', value: e2e },
    { metric: 'tests.total', value: total },
    { metric: 'tests.e2e.share', value: Math.round((1000 * e2e) / total) / 10, unit: '%' },
    { metric: 'tests.failed', value: vitest.numFailedTests },
    { metric: 'tests.duration', value: Math.round(duration), unit: 's' },
  );
}
const summary = join(ROOT, 'reports/coverage/coverage-summary.json');
if (existsSync(summary) && JSON.parse(readFileSync(summary, 'utf8')).total) {
  const { total } = JSON.parse(readFileSync(summary, 'utf8'));
  for (const k of ['lines', 'branches', 'functions', 'statements']) measurements.push({ metric: `coverage.${k}`, value: total[k].pct, unit: '%' });
}
writeMetrics('repo-tests', measurements);
