/**
 * Sensor repo-audit (ADR "Vulnerable dependencies blocked"): the npm registry's advisories for the versions in
 * pnpm-lock.yaml (pnpm audit --json, all dependencies), judged by scripts/audit.mjs with the reviewed statements of
 * scripts/vulnerability-statements.json.
 *   deps.vulnerabilities.blocking       high or critical advisories with a fixed version
 *   deps.vulnerabilities.overdue        critical advisories open over 7 days, high ones over 30 days
 *   deps.vulnerabilities{severity=...}  advisories per severity; {scope=prod} the same for production dependencies
 * When the registry cannot be reached it measures nothing (and says so) rather than a number it does not know.
 */
import { judgeAudit, readStatements, runAudit } from '../audit.mjs';
import { ROOT, writeMetrics } from './lib.mjs';

try {
  const statements = readStatements(ROOT);
  const all = judgeAudit(runAudit(ROOT), { statements });
  const prod = judgeAudit(runAudit(ROOT, { prod: true }), { statements });
  for (const f of all.blocking) console.log(`blocking: ${f.severity} ${f.id} ${f.package} (fixed in ${f.fixedIn})`);
  writeMetrics('repo-audit', [
    { metric: 'deps.vulnerabilities.blocking', value: all.blocking.length },
    { metric: 'deps.vulnerabilities.overdue', value: all.overdue.length },
    ...['critical', 'high', 'moderate', 'low'].map((severity) => ({ metric: 'deps.vulnerabilities', value: all.counts[severity] ?? 0, labels: { severity } })),
    { metric: 'deps.vulnerabilities.blocking', value: prod.blocking.length, labels: { scope: 'prod' } },
    { metric: 'deps.vulnerabilities.overdue', value: prod.overdue.length, labels: { scope: 'prod' } },
  ]);
} catch (e) {
  console.error(`repo-audit measured nothing: ${e.message}`);
}
