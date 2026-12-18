#!/usr/bin/env node
/**
 * The parts of Foligraph are the workspace packages (pnpm-workspace.yaml: packages/*, apps/*). A part may use
 * another only when its package.json declares it (dependencies, devDependencies or peerDependencies), only through
 * that package's published entry points (its "exports", or the package name alone when it has none), and never by
 * a relative path into the other package's folder; and no cycle may run through the parts.
 *
 * node scripts/check-boundaries.mjs [root]   prints every violation and exits 1 when there is one.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { parseYaml } from './lib/yaml.mjs';

const SKIP = new Set(['node_modules', 'dist', 'out', '.next', 'coverage', '.turbo']);
const CODE = /\.(m?[jt]sx?|cjs|cts)$/;
const DECLARED = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'];

/** The workspace packages of the repository at root: [{ name, dir (relative), manifest }]. */
export function workspaceParts(root) {
  const globs = parseYaml(readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8')).packages ?? [];
  const parts = [];
  for (const glob of globs) {
    const m = String(glob).match(/^([^*]+)\/\*$/);
    const dirs = m ? (existsSync(join(root, m[1])) ? readdirSync(join(root, m[1])).map((d) => `${m[1]}/${d}`) : []) : [String(glob)];
    for (const dir of dirs.sort()) {
      const file = join(root, dir, 'package.json');
      if (!existsSync(file)) continue;
      const manifest = JSON.parse(readFileSync(file, 'utf8'));
      parts.push({ name: manifest.name, dir, manifest });
    }
  }
  return parts;
}

function sourceFiles(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') || SKIP.has(e.name)) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...sourceFiles(p));
    else if (CODE.test(e.name) && !e.name.endsWith('.d.ts')) out.push(p);
  }
  return out;
}

/** The module specifiers a source file imports, exports from, requires or imports dynamically (strings in the code are not). */
export function importsOf(code, fileName = 'x.ts') {
  return ts.preProcessFile(code, true, true).importedFiles.map((f) => f.fileName);
}

/** The subpaths a package lets others import: its "exports" keys, or "." alone. */
function entryPoints(manifest) {
  const exp = manifest.exports;
  if (!exp || typeof exp === 'string' || Object.keys(exp).every((k) => !k.startsWith('.'))) return new Set(['.']);
  return new Set(Object.keys(exp));
}

/**
 * Checks the parts of the workspace at root. Returns { parts, undeclared, deepImports, cycles }: each violation
 * names the file (relative to root), the part and what it imported; each cycle lists the parts around it.
 */
export function checkBoundaries(root) {
  root = resolve(root);
  const parts = workspaceParts(root);
  const byName = new Map(parts.map((p) => [p.name, p]));
  const owner = (abs) => parts.find((p) => abs === join(root, p.dir) || abs.startsWith(join(root, p.dir) + sep));
  const undeclared = [];
  const deepImports = [];
  const edges = new Map(parts.map((p) => [p.name, new Set()]));
  for (const part of parts) {
    const declared = new Set(DECLARED.flatMap((k) => Object.keys(part.manifest[k] ?? {})));
    for (const dep of declared) if (byName.has(dep) && dep !== part.name) edges.get(part.name).add(dep);
    for (const file of sourceFiles(join(root, part.dir))) {
      const rel = relative(root, file).split(sep).join('/');
      for (const spec of importsOf(readFileSync(file, 'utf8'), file)) {
        if (spec.startsWith('.')) {
          const target = owner(resolve(dirname(file), spec));
          if (target && target !== part) {
            deepImports.push({ file: rel, part: part.name, target: target.name, specifier: spec, reason: 'a relative path into another package' });
            edges.get(part.name).add(target.name);
          }
          continue;
        }
        const m = spec.match(/^((?:@[^/]+\/)?[^/]+)(\/.*)?$/);
        const target = m && byName.get(m[1]);
        if (!target || target === part) continue;
        edges.get(part.name).add(target.name);
        if (!declared.has(target.name)) undeclared.push({ file: rel, part: part.name, target: target.name, specifier: spec });
        const sub = m[2] ? `.${m[2]}` : '.';
        if (!entryPoints(target.manifest).has(sub))
          deepImports.push({ file: rel, part: part.name, target: target.name, specifier: spec, reason: `not an entry point of ${target.name}` });
      }
    }
  }
  return { parts: parts.map((p) => p.name), undeclared, deepImports, cycles: findCycles(edges) };
}

/** Every elementary cycle of the graph once, as the list of its nodes, starting at its smallest name. */
export function findCycles(edges) {
  const cycles = [];
  const seen = new Set();
  const names = [...edges.keys()].sort();
  for (const start of names) {
    const walk = (node, path) => {
      for (const next of [...(edges.get(node) ?? [])].sort()) {
        if (next === start) {
          const key = path.join('>');
          if (!seen.has(key)) {
            seen.add(key);
            cycles.push([...path]);
          }
        } else if (next > start && !path.includes(next)) walk(next, [...path, next]);
      }
    };
    walk(start, [start]);
  }
  return cycles;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
  if (!statSync(root).isDirectory()) throw new Error(`${root} is not a folder`);
  const r = checkBoundaries(root);
  for (const v of r.undeclared) console.log(`undeclared  ${v.file}: ${v.part} imports ${v.specifier}, which its package.json does not declare`);
  for (const v of r.deepImports) console.log(`deep import ${v.file}: ${v.part} imports ${v.specifier} (${v.reason})`);
  for (const c of r.cycles) console.log(`cycle       ${[...c, c[0]].join(' -> ')}`);
  const n = r.undeclared.length + r.deepImports.length + r.cycles.length;
  console.log(n ? `${n} boundary violations among ${r.parts.length} parts` : `${r.parts.length} parts, no boundary violations`);
  process.exit(n ? 1 : 0);
}
