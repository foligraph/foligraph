/**
 * Shared by the fe-* sensors and their tests (not a sensor itself): the two front ends (the Studio and the
 * website), the JavaScript their exported pages load, the UI frameworks a package.json may declare, the
 * end of support of a release on endoflife.date, and a static server for an exported site.
 */
import { createReadStream, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, relative, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ROOT } from './lib.mjs';

/** The front ends of Foligraph by the model's element: the app, its folder and the device it is judged on. */
export const APPS = {
  studio: { label: 'Studio', dir: 'apps/studio', device: 'desktop' },
  website: { label: 'Website', dir: 'apps/website', device: 'mobile' },
};

/**
 * The apps a sensor run measures: both, whatever element of the --context it runs for. The model runs a sensor
 * once for each element the ADR constrains (the Studio and the Website), and checks each of the fitness
 * function's conditions, which name their app ({app=studio}, {app=website}), for every one of them. Lighthouse
 * reports newer than an hour are read again, so the second run costs little.
 */
export function appsOf() {
  return Object.keys(APPS);
}

/** UI frameworks other than React, by their npm package (ADR "Built with React"). */
export const OTHER_UI_FRAMEWORKS = ['@angular/core', 'vue', 'nuxt', 'svelte', '@sveltejs/kit', 'preact', 'solid-js', 'lit', '@builder.io/qwik', 'ember-source'];

/** The packages of OTHER_UI_FRAMEWORKS a package.json declares (dependencies, dev, peer or optional). */
export function otherUiFrameworks(pkg) {
  const names = new Set(['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'].flatMap((k) => Object.keys(pkg?.[k] ?? {})));
  return OTHER_UI_FRAMEWORKS.filter((f) => names.has(f));
}

const SKIP = new Set(['node_modules', '.next', 'out', 'dist', '.git', 'reports', '.lighthouseci', 'coverage']);

/** Every package.json of the repository (relative paths), outside node_modules and build output. */
export function packageJsons(root = ROOT) {
  const found = [];
  const walk = (dir) => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      if (d.isDirectory()) {
        if (!SKIP.has(d.name) && !d.name.startsWith('.')) walk(join(dir, d.name));
      } else if (d.name === 'package.json') found.push(relative(root, join(dir, d.name)));
    }
  };
  walk(root);
  return found.sort();
}

/** The scripts an exported HTML page loads on its first view: every <script src>, but not the noModule polyfills a modern browser skips. */
export function firstLoadScripts(html) {
  const srcs = [];
  for (const m of html.matchAll(/<script\b([^>]*)>/gi)) {
    const attrs = m[1];
    const src = /\bsrc="([^"]+)"/i.exec(attrs)?.[1];
    if (src && !/\bnomodule\b/i.test(attrs) && !srcs.includes(src)) srcs.push(src);
  }
  return srcs;
}

/** The pages of an exported site (out/): "/" for index.html, "/changes/" for changes/index.html; the 404 page left out. */
export function exportedPages(outDir) {
  const pages = [];
  const walk = (dir) => {
    for (const d of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, d.name);
      if (d.isDirectory()) {
        if (d.name !== '_next' && d.name !== '404') walk(p);
      } else if (d.name === 'index.html') {
        const route = relative(outDir, dir).split(sep).filter(Boolean).join('/');
        pages.push({ page: route ? `/${route}/` : '/', file: p });
      }
    }
  };
  walk(outDir);
  return pages.sort((a, b) => a.page.localeCompare(b.page));
}

/**
 * The JavaScript each page of an exported site loads on its first view, compressed with gzip (level 9), as a
 * static host sends it: [{ page, bytes, scripts }].
 */
export function firstLoadBytes(outDir) {
  return exportedPages(outDir).map(({ page, file }) => {
    const scripts = firstLoadScripts(readFileSync(file, 'utf8'));
    const bytes = scripts.reduce((sum, src) => {
      const path = join(outDir, decodeURIComponent(src.replace(/^\//, '').replace(/[?#].*$/, '')));
      return sum + (existsSync(path) ? gzipSync(readFileSync(path), { level: 9 }).length : 0);
    }, 0);
    return { page, bytes, scripts: scripts.length };
  });
}

const DAY = 86_400_000;

/**
 * The end of support of `cycle` among endoflife.date's releases of a product (its /api/<product>.json):
 * { eol: 'YYYY-MM-DD' | null (not announced) , daysLeft: number | null }, or null when the cycle is not listed.
 */
export function endOfSupport(releases, cycle, today = new Date()) {
  const r = releases.find((x) => String(x.cycle) === String(cycle));
  if (!r) return null;
  if (r.eol === false) return { eol: null, daysLeft: null };
  if (r.eol === true) return { eol: 'past', daysLeft: 0 };
  const day = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return { eol: r.eol, daysLeft: Math.round((Date.parse(r.eol) - day) / DAY) };
}

/** The major of an installed package of an app ("next" in apps/website: "15"), or null. */
export function installedMajor(appDir, pkg) {
  const file = resolve(ROOT, appDir, 'node_modules', pkg, 'package.json');
  if (!existsSync(file)) return null;
  return String(JSON.parse(readFileSync(file, 'utf8')).version).split('.')[0];
}

export const median = (values) => {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return NaN;
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
};

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8', '.json': 'application/json', '.ico': 'image/x-icon' };
const COMPRESSED = new Set(['.html', '.js', '.css', '.svg', '.txt', '.json']);

/**
 * Serves an exported site (out/) on loopback as a static host does: "/x/" from x/index.html, text gzipped
 * when the browser accepts it, 404.html for what is not there. Resolves to { url, close }.
 */
export async function serveStatic(dir, port = 0) {
  const root = resolve(dir);
  const server = createServer((req, res) => {
    let path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
    if (path.endsWith('/')) path += 'index.html';
    let file = resolve(root, `.${path}`);
    let status = 200;
    if (!file.startsWith(root) || !existsSync(file) || !statSync(file).isFile()) {
      file = join(root, '404.html');
      status = 404;
    }
    const ext = extname(file);
    const headers = { 'content-type': TYPES[ext] ?? 'application/octet-stream', 'cache-control': 'no-cache' };
    if (COMPRESSED.has(ext) && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
      res.writeHead(status, { ...headers, 'content-encoding': 'gzip', vary: 'accept-encoding' });
      res.end(gzipSync(readFileSync(file)));
      return;
    }
    res.writeHead(status, headers);
    createReadStream(file).pipe(res);
  });
  await new Promise((ok) => server.listen(port, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((ok) => server.close(ok)) };
}
