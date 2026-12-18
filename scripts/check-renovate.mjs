#!/usr/bin/env node
/**
 * What renovate.json makes Renovate do with an update, worked out from its rules the way Renovate applies them
 * (the top-level settings, then every packageRule that matches, in order, the later winning), and the checks of
 * ADR "Renovate merges patch and minor updates on its own" over it:
 *  - a patch or minor update of a package at 1.0.0 or above merges on its own, once 3 days old and checked;
 *  - a major update and any update of a 0.x package waits for a person, labelled for it;
 *  - nothing else merges on its own; checks are never skipped; the lockfile is refreshed weekly.
 *
 * node scripts/check-renovate.mjs [root]   prints every problem and exits 1 when there is one.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MIN_AGE_DAYS = 3;

/** "3 days" → 3. */
export function days(age) {
  const m = String(age ?? '').match(/^(\d+)\s*(day|days|d)$/);
  return m ? Number(m[1]) : 0;
}

function regex(pattern) {
  const m = pattern.match(/^(!?)\/(.*)\/([a-z]*)$/);
  return m ? { not: m[1] === '!', re: new RegExp(m[2], m[3]) } : null;
}

function glob(pattern) {
  let re = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === '*' && pattern[i + 1] === '*') {
      re += '.*';
      i++;
    } else if (c === '*') re += '[^/]*';
    else if (c === '{') {
      const end = pattern.indexOf('}', i);
      re += `(?:${pattern.slice(i + 1, end).split(',').map((p) => p.replace(/[.+?^$()|[\]\\/]/g, '\\$&')).join('|')})`;
      i = end;
    } else re += c.replace(/[.+?^$()|[\]\\/]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

function matchesName(patterns, name) {
  return patterns.some((p) => {
    const r = regex(p);
    if (r) return r.re.test(name) !== r.not;
    return /[*{]/.test(p) ? glob(p).test(name) : p === name;
  });
}

function matches(rule, u) {
  if (rule.matchUpdateTypes && !rule.matchUpdateTypes.includes(u.updateType)) return false;
  if (rule.matchPackageNames && !matchesName(rule.matchPackageNames, u.depName)) return false;
  if (rule.matchCurrentVersion) {
    const r = regex(rule.matchCurrentVersion);
    if (!r) throw new Error(`matchCurrentVersion ${rule.matchCurrentVersion}: only /regex/ and !/regex/ are read`);
    if (r.re.test(u.currentVersion) === r.not) return false;
  }
  return true;
}

/**
 * What the configuration does with one update { depName, currentVersion, updateType, ageDays }:
 * { enabled, automerge (merged without a person), pending (waiting for its minimum release age), labels }.
 */
export function decide(config, update) {
  let s = { enabled: config.enabled !== false, automerge: Boolean(config.automerge), labels: [...(config.labels ?? [])], minimumReleaseAge: config.minimumReleaseAge, ignoreTests: Boolean(config.ignoreTests) };
  if (update.updateType === 'lockFileMaintenance') {
    const l = config.lockFileMaintenance ?? {};
    s = { ...s, enabled: Boolean(l.enabled), automerge: Boolean(l.automerge ?? false) };
  } else
    for (const rule of config.packageRules ?? []) {
      if (!matches(rule, update)) continue;
      if ('enabled' in rule) s.enabled = rule.enabled !== false;
      if ('automerge' in rule) s.automerge = Boolean(rule.automerge);
      if ('ignoreTests' in rule) s.ignoreTests = Boolean(rule.ignoreTests);
      if ('minimumReleaseAge' in rule) s.minimumReleaseAge = rule.minimumReleaseAge;
      if (rule.labels) s.labels = [...rule.labels];
      if (rule.addLabels) s.labels = [...new Set([...s.labels, ...rule.addLabels])];
    }
  const pending = (update.ageDays ?? Infinity) < days(s.minimumReleaseAge);
  return { enabled: s.enabled, automerge: s.enabled && s.automerge && !pending, pending, labels: s.labels, ignoreTests: s.ignoreTests };
}

/** Every way the configuration departs from the ADR. */
export function renovateProblems(config) {
  const problems = [];
  const say = (m) => problems.push(m);
  if (days(config.minimumReleaseAge) < MIN_AGE_DAYS) say(`minimumReleaseAge is not ${MIN_AGE_DAYS} days`);
  if (!(config.labels ?? []).includes('dependencies')) say('update pull requests are not labelled dependencies');
  if (JSON.stringify(config).includes('"ignoreTests":true')) say('an automerge skips the checks (ignoreTests)');
  if (config.automerge) say('everything merges on its own (top-level automerge)');
  for (const rule of config.packageRules ?? []) {
    if (!rule.automerge) continue;
    const types = rule.matchUpdateTypes ?? [];
    if (!types.length || types.some((t) => t !== 'patch' && t !== 'minor')) say(`an automerge rule reaches past patch and minor updates: ${JSON.stringify(types)}`);
    if (rule.matchCurrentVersion !== '!/^0/') say('an automerge rule reaches 0.x packages (matchCurrentVersion "!/^0/")');
    if (rule.automergeType && rule.automergeType !== 'pr') say(`an automerge rule merges without a pull request (${rule.automergeType})`);
  }
  const lock = config.lockFileMaintenance ?? {};
  if (!lock.enabled || !(lock.schedule ?? []).some((s) => /on (monday|tuesday|wednesday|thursday|friday|saturday|sunday)|every weekend/.test(s)))
    say('lockfile maintenance does not run weekly');
  const cases = [
    [{ depName: 'stable', currentVersion: '1.4.0', updateType: 'minor', ageDays: MIN_AGE_DAYS }, true, null],
    [{ depName: 'stable', currentVersion: '1.4.0', updateType: 'patch', ageDays: MIN_AGE_DAYS }, true, null],
    [{ depName: 'stable', currentVersion: '1.4.0', updateType: 'minor', ageDays: MIN_AGE_DAYS - 1 }, false, null],
    [{ depName: 'stable', currentVersion: '1.4.0', updateType: 'major', ageDays: 30 }, false, 'major-update'],
    [{ depName: 'early', currentVersion: '0.24.0', updateType: 'minor', ageDays: 30 }, false, 'pre-1.0'],
    [{ depName: 'early', currentVersion: '0.24.0', updateType: 'patch', ageDays: 30 }, false, 'pre-1.0'],
  ];
  for (const [u, merges, label] of cases) {
    const d = decide(config, u);
    if (d.automerge !== merges) say(`a ${u.updateType} update of ${u.currentVersion}, ${u.ageDays} days old, ${merges ? 'does not merge' : 'merges'} on its own`);
    if (label && !d.labels.includes(label)) say(`a ${u.updateType} update of ${u.currentVersion} is not labelled ${label}`);
  }
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
  const problems = renovateProblems(JSON.parse(readFileSync(join(root, 'renovate.json'), 'utf8')));
  for (const p of problems) console.log(`renovate.json: ${p}`);
  console.log(problems.length ? `${problems.length} problems` : 'renovate.json: as the ADR decides');
  process.exit(problems.length ? 1 : 0);
}
