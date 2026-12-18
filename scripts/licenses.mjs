#!/usr/bin/env node
/**
 * The licences of the dependencies Foligraph is built from (pnpm licenses list --json --prod: every package of the
 * workspace, without its devDependencies) against scripts/license-policy.json: an SPDX expression is allowed when
 * the licences it needs (AND) or one it offers (OR) are on the allowlist; a package outside it is a violation
 * unless an exception of the policy names it, with its licence and the reason.
 *
 * node scripts/licenses.mjs   prints the violations and exits 1 when there is one.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function readPolicy(root = ROOT) {
  return JSON.parse(readFileSync(join(root, 'scripts/license-policy.json'), 'utf8'));
}

/** Whether the SPDX expression is satisfied by the allowed licences. */
export function allows(expression, allowed) {
  const set = new Set(allowed);
  const expr = String(expression ?? '').trim();
  if (!expr) return false;
  const or = splitTop(strip(expr), 'OR');
  if (or.length > 1) return or.some((e) => allows(e, allowed));
  const and = splitTop(strip(expr), 'AND');
  if (and.length > 1) return and.every((e) => allows(e, allowed));
  return set.has(strip(expr).replace(/\+$/, ''));
}

function strip(e) {
  e = e.trim();
  while (e.startsWith('(') && e.endsWith(')') && splitTop(e.slice(1, -1), 'OR').join('') !== '' && balanced(e.slice(1, -1))) e = e.slice(1, -1).trim();
  return e;
}

function balanced(e) {
  let depth = 0;
  for (const c of e) {
    if (c === '(') depth++;
    if (c === ')' && --depth < 0) return false;
  }
  return depth === 0;
}

function splitTop(e, op) {
  const parts = [];
  let depth = 0;
  let start = 0;
  const words = e.split(/(\s+)/);
  let pos = 0;
  for (const w of words) {
    for (const c of w) depth += c === '(' ? 1 : c === ')' ? -1 : 0;
    if (depth === 0 && w === op) {
      parts.push(e.slice(start, pos).trim());
      start = pos + w.length;
    }
    pos += w.length;
  }
  parts.push(e.slice(start).trim());
  return parts.filter(Boolean);
}

function glob(pattern, name) {
  return new RegExp(`^${pattern.replace(/[.+?^$()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`).test(name);
}

/**
 * Judges a `pnpm licenses list --json` listing ({ <licence>: [{ name, versions }] }) by the policy:
 * { packages, violations: [{ name, versions, license }], excepted: [{ name, license, reason }] }.
 */
export function judgeLicenses(listing, policy) {
  const violations = [];
  const excepted = [];
  let packages = 0;
  for (const [license, list] of Object.entries(listing)) {
    for (const p of list) {
      packages++;
      const lic = p.license ?? license;
      if (allows(lic, policy.allowed)) continue;
      const exception = (policy.exceptions ?? []).find((x) => glob(x.package, p.name) && x.license === lic);
      if (exception) excepted.push({ name: p.name, license: lic, reason: exception.reason });
      else violations.push({ name: p.name, versions: p.versions, license: lic });
    }
  }
  return { packages, violations, excepted };
}

/** The listing of the workspace at root, as pnpm gives it. */
export function listLicenses(root = ROOT) {
  return JSON.parse(execFileSync('pnpm', ['licenses', 'list', '--json', '--prod'], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = judgeLicenses(listLicenses(), readPolicy());
  for (const v of r.violations) console.log(`not allowed: ${v.name}@${v.versions.join(', ')} (${v.license})`);
  for (const x of r.excepted) console.log(`exception:   ${x.name} (${x.license}): ${x.reason}`);
  console.log(`${r.packages} packages, ${r.violations.length} licence violations, ${r.excepted.length} recorded exceptions`);
  process.exit(r.violations.length ? 1 : 0);
}
