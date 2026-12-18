#!/usr/bin/env node
/**
 * Known vulnerabilities in the dependencies of the workspace (pnpm audit --json: the advisories of the npm
 * registry for the versions in pnpm-lock.yaml), judged as ADR "Vulnerable dependencies blocked" decides:
 *  - blocking: a high or critical advisory with a fixed version: the pull-request check fails until it is fixed;
 *  - warnings: lower advisories, and those without a fixed version yet;
 *  - overdue: a critical advisory open more than 7 days after its publication, a high one more than 30 days.
 * An advisory the project is not affected by is recorded, reviewed, in scripts/vulnerability-statements.json
 * ({ advisory, package, reason, reviewedBy, date }), which takes it out of the blocking and overdue ones.
 *
 * node scripts/audit.mjs [--prod]   prints the findings and exits 1 when one blocks or is overdue.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const DEADLINE_DAYS = { critical: 7, high: 30 };
const DAY = 86_400_000;

export function readStatements(root = ROOT) {
  const file = join(root, 'scripts/vulnerability-statements.json');
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')).statements ?? [] : [];
}

/**
 * Judges a `pnpm audit --json` report: { counts: { low, moderate, high, critical }, blocking, warnings, overdue, stated },
 * each finding { id, package, severity, fixedIn, ageDays, versions }.
 */
export function judgeAudit(report, { now = Date.now(), statements = [] } = {}) {
  const counts = { info: 0, low: 0, moderate: 0, high: 0, critical: 0 };
  const result = { counts, blocking: [], warnings: [], overdue: [], stated: [] };
  for (const a of Object.values(report.advisories ?? {})) {
    const f = {
      id: a.github_advisory_id ?? String(a.id),
      package: a.module_name,
      severity: a.severity,
      fixedIn: a.patched_versions && a.patched_versions !== '<0.0.0' ? a.patched_versions : null,
      ageDays: Math.floor((now - Date.parse(a.created)) / DAY),
      versions: [...new Set((a.findings ?? []).map((x) => x.version))],
    };
    counts[f.severity] = (counts[f.severity] ?? 0) + 1;
    if (statements.some((s) => s.advisory === f.id && (!s.package || s.package === f.package))) {
      result.stated.push(f);
      continue;
    }
    const serious = f.severity === 'high' || f.severity === 'critical';
    (serious && f.fixedIn ? result.blocking : result.warnings).push(f);
    if (serious && f.ageDays > DEADLINE_DAYS[f.severity]) result.overdue.push(f);
  }
  return result;
}

/** pnpm audit --json of the workspace at root (all dependencies, or the production ones). */
export function runAudit(root = ROOT, { prod = false } = {}) {
  let out;
  try {
    out = execFileSync('pnpm', ['audit', '--json', ...(prod ? ['--prod'] : [])], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (e) {
    out = e.stdout; // pnpm audit exits 1 when it finds anything
  }
  const report = JSON.parse(out);
  if (report.error) throw new Error(`pnpm audit: ${report.error.message ?? report.error.code}`);
  return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = judgeAudit(runAudit(ROOT, { prod: process.argv.includes('--prod') }), { statements: readStatements() });
  const line = (f) => `${f.severity.padEnd(8)} ${f.id} ${f.package}@${f.versions.join(',')}${f.fixedIn ? ` (fixed in ${f.fixedIn})` : ' (no fix yet)'}, ${f.ageDays} days old`;
  for (const f of r.blocking) console.log(`blocks:  ${line(f)}`);
  for (const f of r.overdue) console.log(`overdue: ${line(f)}`);
  for (const f of r.warnings) console.log(`warning: ${line(f)}`);
  console.log(`${r.blocking.length} blocking, ${r.overdue.length} past their deadline, ${r.warnings.length} warnings, ${r.stated.length} not affected (statements)`);
  process.exit(r.blocking.length || r.overdue.length ? 1 : 0);
}
