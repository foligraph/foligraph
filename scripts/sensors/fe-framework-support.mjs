// Fitness function "Framework still supported": the end of support, on endoflife.date, of the majors each front
// end is built with: React and Next.js as installed in apps/<app>, and the Node.js that builds it (the one
// running this sensor). Per app and product, the days left (none when no end is announced):
//   fe.framework.days_left{app,product,cycle} (d), and fe.framework.near_eol{app}: how many of them end
//   within 180 days (ADR "Built with React": each major replaced at least 180 days before its end).
import { APPS, appsOf, endOfSupport, installedMajor } from './fe-lib.mjs';
import { context, writeMetrics } from './lib.mjs';

const WITHIN = 180;
const releases = new Map();
async function releasesOf(product) {
  if (!releases.has(product)) {
    const res = await fetch(`https://endoflife.date/api/${product}.json`, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`endoflife.date answered ${res.status} for ${product}`);
    releases.set(product, await res.json());
  }
  return releases.get(product);
}

const measurements = [];
for (const app of appsOf(context())) {
  const cycles = { react: installedMajor(APPS[app].dir, 'react'), nextjs: installedMajor(APPS[app].dir, 'next'), nodejs: process.versions.node.split('.')[0] };
  let near = 0;
  let known = 0;
  for (const [product, cycle] of Object.entries(cycles)) {
    if (!cycle) continue;
    try {
      const end = endOfSupport(await releasesOf(product), cycle);
      if (!end) {
        console.error(`fe-framework-support: ${product} ${cycle} is not on endoflife.date`);
        near++;
        continue;
      }
      known++;
      if (end.daysLeft === null) continue;
      measurements.push({ metric: 'fe.framework.days_left', value: end.daysLeft, unit: 'd', labels: { app, product, cycle } });
      if (end.daysLeft < WITHIN) {
        near++;
        console.error(`fe-framework-support: ${app}: ${product} ${cycle} reaches its end of support on ${end.eol}, in ${end.daysLeft} days`);
      }
    } catch (e) {
      console.error(`fe-framework-support: ${e.message}`);
    }
  }
  // Nothing looked up (no network): nothing measured, rather than a count of 0.
  if (known) measurements.push({ metric: 'fe.framework.near_eol', value: near, labels: { app } });
}
writeMetrics('fe-framework-support', measurements);
