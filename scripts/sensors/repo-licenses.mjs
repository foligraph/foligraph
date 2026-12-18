/**
 * Sensor repo-licenses (fitness function "Open-source licenses"): the licences of the production dependencies of
 * every workspace package (pnpm licenses list --json --prod) against scripts/license-policy.json.
 *   deps.license.violations  packages whose licence the policy neither allows nor excepts
 *   deps.license.exceptions  packages let through by a recorded exception
 *   deps.license.packages    packages read
 */
import { judgeLicenses, listLicenses, readPolicy } from '../licenses.mjs';
import { ROOT, writeMetrics } from './lib.mjs';

const r = judgeLicenses(listLicenses(ROOT), readPolicy(ROOT));
for (const v of r.violations) console.log(`not allowed: ${v.name} (${v.license})`);
writeMetrics('repo-licenses', [
  { metric: 'deps.license.violations', value: r.violations.length },
  { metric: 'deps.license.exceptions', value: r.excepted.length },
  { metric: 'deps.license.packages', value: r.packages },
]);
