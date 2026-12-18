// Fitness functions "Lab budget on phones", "Studio Web Vitals" and "Studio zero layout shift": Lighthouse (the
// root's lighthouse, in the Chrome installed on the machine, headless) three times on each main page of a front
// end, judged on the device the ADR "Pages held to the Core Web Vitals" decides:
//   - the website (apps/website/out, served gzipped as a static host serves it) with Lighthouse's mobile
//     default: a mid-range phone on a slow 4G connection, simulated;
//   - the Studio (apps/studio/out, served by the real Studio helper on a git working copy of the fixture
//     acme-content, with a change "spring-campaign") with Lighthouse's desktop preset.
// The reports go to .lighthouseci/ (radical sense lighthouse reads them too); a page's reports newer than both the
// app's build and an hour ago are read again instead of running Lighthouse, since the sensor runs once per element
// the ADR constrains. Per page, the median of the runs:
//   web.lab.{lcp,fcp,tbt,speed_index} (ms), web.lab.cls, web.lab.{bytes,script_bytes} (B), web.lab.score{category}
// labelled app, page and device; over the pages: web.lab.<metric>.max{app,device} and web.lab.score.min{app,device,category}.
import { execFile, execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { APPS, appsOf, median, serveStatic } from './fe-lib.mjs';
import { context, writeMetrics, ROOT } from './lib.mjs';

const RUNS = 3;
const REUSE_MS = 60 * 60_000;
const OUT = resolve(ROOT, '.lighthouseci');
const CHROME = process.env.CHROME_PATH ?? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium'].find((p) => existsSync(p));
const LIGHTHOUSE = resolve(ROOT, 'node_modules/.bin/lighthouse');

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

/** The Studio served by its helper on a working copy of acme-content with one change: { url (with the token), close }. */
async function studio() {
  const helperPath = createRequire(resolve(ROOT, 'apps/studio/package.json')).resolve('@foligraph/studio-helper');
  const { startHelper } = await import(pathToFileURL(helperPath).href);
  const dir = mkdtempSync(join(tmpdir(), 'foligraph-lighthouse-'));
  const origin = join(dir, 'origin.git');
  const work = join(dir, 'work');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', origin]);
  execFileSync('git', ['clone', '-q', origin, work], { stdio: 'ignore' });
  for (const [k, v] of [['user.name', 'Lighthouse'], ['user.email', 'lighthouse@example.com'], ['commit.gpgsign', 'false']]) git(work, 'config', k, v);
  git(work, 'checkout', '-q', '-b', 'main');
  cpSync(resolve(ROOT, 'fixtures/acme-content'), work, { recursive: true });
  git(work, 'add', '-A');
  git(work, 'commit', '-q', '-m', 'Initial content');
  git(work, 'push', '-q', '-u', 'origin', 'main');
  git(work, 'checkout', '-q', '-b', 'change/spring-campaign');
  const meta = join(work, 'content/home/meta.json');
  writeFileSync(meta, readFileSync(meta, 'utf8').replace('"Acme"', '"Spring sale at Acme"'));
  git(work, 'commit', '-q', '-am', 'Renamed Acme to Spring sale at Acme');
  git(work, 'checkout', '-q', 'main');
  const helper = await startHelper({ root: work, studioDir: resolve(ROOT, 'apps/studio/out'), hosting: null, credentialsCheck: async () => false });
  return {
    url: helper.url,
    close: async () => {
      await helper.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Runs Lighthouse once, without blocking this process, which serves the pages; the report (LHR) or null. */
async function lighthouse(url, device, file) {
  const args = [url, '--output=json', `--output-path=${file}`, '--quiet', '--only-categories=performance,accessibility,best-practices,seo', '--chrome-flags=--headless=new --no-first-run --no-default-browser-check'];
  if (device === 'desktop') args.push('--preset=desktop');
  try {
    await promisify(execFile)(LIGHTHOUSE, args, { env: { ...process.env, CHROME_PATH: CHROME }, timeout: 180_000, maxBuffer: 64 * 1024 * 1024 });
    const lhr = JSON.parse(readFileSync(file, 'utf8'));
    return lhr.runtimeError ? null : lhr;
  } catch (e) {
    console.error(`fe-lighthouse: ${url}: ${String(e.stderr ?? e.message).split('\n').slice(-3).join(' ')}`);
    return null;
  }
}

const AUDITS = { lcp: 'largest-contentful-paint', fcp: 'first-contentful-paint', tbt: 'total-blocking-time', cls: 'cumulative-layout-shift', speed_index: 'speed-index' };
const UNIT = { lcp: 'ms', fcp: 'ms', tbt: 'ms', speed_index: 'ms', bytes: 'B', script_bytes: 'B' };

function valuesOf(lhr) {
  const v = Object.fromEntries(Object.entries(AUDITS).map(([k, id]) => [k, lhr.audits[id]?.numericValue]));
  const items = lhr.audits['network-requests']?.details?.items ?? [];
  v.bytes = items.reduce((s, i) => s + (i.transferSize ?? 0), 0);
  v.script_bytes = items.filter((i) => i.resourceType === 'Script').reduce((s, i) => s + (i.transferSize ?? 0), 0);
  for (const [c, cat] of Object.entries(lhr.categories)) v[`score:${c}`] = Math.round((cat.score ?? 0) * 100);
  return v;
}

const measurements = [];
if (!CHROME) console.error('fe-lighthouse: no Chrome found (set CHROME_PATH)');
mkdirSync(OUT, { recursive: true });
for (const app of CHROME ? appsOf(context()) : []) {
  const { device, dir } = APPS[app];
  if (!existsSync(resolve(ROOT, dir, 'out/index.html'))) {
    console.error(`fe-lighthouse: ${dir}/out is not built ("pnpm --filter @foligraph/${app} build")`);
    continue;
  }
  const built = statSync(resolve(ROOT, dir, 'out/index.html')).mtimeMs;
  let server;
  try {
    server = app === 'studio' ? await studio() : await serveStatic(resolve(ROOT, dir, 'out'));
    const base = new URL(server.url);
    const pages = app === 'studio' ? ['/', '/changes/', '/changes/review/?name=spring-campaign'] : ['/'];
    const perPage = [];
    for (const page of pages) {
      const url = `${base.origin}${page}${base.hash}`;
      const runs = [];
      const slug = page.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home';
      const files = Array.from({ length: RUNS }, (_, i) => join(OUT, `${app}-${slug}-${device}-${i + 1}.json`));
      // The fitness functions of one run of radical sense each name this sensor: the reports of the same build,
      // made within the hour, are read again rather than made again.
      const fresh = files.every((f) => existsSync(f) && statSync(f).mtimeMs > Math.max(built, Date.now() - REUSE_MS));
      for (const file of files) {
        const lhr = fresh ? JSON.parse(readFileSync(file, 'utf8')) : await lighthouse(url, device, file);
        if (lhr && !lhr.runtimeError) runs.push(valuesOf(lhr));
      }
      if (!runs.length) continue;
      const m = Object.fromEntries(Object.keys(runs[0]).map((k) => [k, median(runs.map((r) => r[k]))]));
      perPage.push(m);
      for (const [k, value] of Object.entries(m)) {
        if (!Number.isFinite(value)) continue;
        const [name, category] = k.split(':');
        measurements.push({ metric: `web.lab.${name}`, value: +value.toFixed(name === 'cls' ? 4 : 0), ...(UNIT[name] ? { unit: UNIT[name] } : {}), labels: { app, page, device, ...(category ? { category } : {}) } });
      }
    }
    if (!perPage.length) continue;
    for (const k of Object.keys(perPage[0])) {
      const [name, category] = k.split(':');
      const values = perPage.map((p) => p[k]).filter(Number.isFinite);
      if (!values.length) continue;
      const value = category ? Math.min(...values) : Math.max(...values);
      measurements.push({ metric: `web.lab.${name}.${category ? 'min' : 'max'}`, value: +value.toFixed(name === 'cls' ? 4 : 0), ...(UNIT[name] ? { unit: UNIT[name] } : {}), labels: { app, device, ...(category ? { category } : {}) } });
    }
  } catch (e) {
    console.error(`fe-lighthouse: ${app}: ${e.message}`);
  } finally {
    await server?.close();
  }
}
writeMetrics('fe-lighthouse', measurements);
