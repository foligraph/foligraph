/**
 * Shared by the sensors of .radical/sensors/sensors.json. radical sense run starts a sensor from the
 * repository's root with --context <json> (the fitness function, its ADR, the element with its paths,
 * and metricsOut: the file to write radical-metrics/1 measurements to). A sensor only measures: it
 * exits 0 whatever it found; the fitness function's conditions in the model judge the numbers.
 *
 * Run one by hand: node scripts/sensors/<name>.mjs --context '{"metricsOut":"reports/metrics/x.json"}'
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** The --context the sensor was started with ({} when run by hand). */
export function context() {
  const i = process.argv.indexOf('--context');
  if (i < 0) return {};
  try {
    return JSON.parse(process.argv[i + 1] ?? '{}');
  } catch {
    return {};
  }
}

/**
 * Writes measurements as radical-metrics/1 to the context's metricsOut (or reports/metrics/<source>.json),
 * and prints them. Each measurement: { metric, value, unit?, labels? }.
 */
export function writeMetrics(source, measurements) {
  const out = context().metricsOut ?? resolve(ROOT, 'reports/metrics', `${source}.json`);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify({ format: 'radical-metrics', version: 1, source, at: new Date().toISOString(), measurements }, null, 2) + '\n');
  for (const m of measurements) {
    const labels = m.labels && Object.keys(m.labels).length ? `{${Object.entries(m.labels).map(([k, v]) => `${k}=${v}`).join(',')}}` : '';
    console.log(`${m.metric}${labels} = ${m.value}${m.unit ? ` ${m.unit}` : ''}`);
  }
}
