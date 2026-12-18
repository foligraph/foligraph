/**
 * The model of Foligraph covers itself: radical check (the version radical.sh pins) finds no accepted ADR
 * without a fitness function, no fitness function without tests or metrics, no scenario that nothing in
 * this repository checks, no requirement without a scenario and no concern left unsettled.
 */
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');

/** The rules that say a part of the model is not covered. */
const COVERAGE = [
  'adr-without-fitness-fn',
  'fitness-fn-without-metrics',
  'scenario-not-verified-here',
  'scenario-without-metrics',
  'requirement-without-scenario',
  'requirement-unsatisfied',
  'need-without-requirement',
  'concern-unaddressed',
];

type Finding = { rule: string; message: string };

function check(): Finding[] {
  let out: string;
  try {
    out = execFileSync('sh', ['radical.sh', 'check', '.radical/model', '--format', 'json', '--no-keep'], {
      cwd: ROOT,
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch (error) {
    // The check exits 1 when it finds anything: its report is on stdout all the same.
    out = String((error as { stdout?: string }).stdout ?? '');
  }
  return (JSON.parse(out) as { findings: Finding[] }).findings;
}

describe('the model of Foligraph', () => {
  it('has no accepted ADR without a fitness function, and no fitness function or scenario that nothing checks', () => {
    const gaps = check().filter((f) => COVERAGE.includes(f.rule));
    expect(gaps.map((f) => `${f.rule}: ${f.message}`)).toEqual([]);
  }, 180_000);
});
