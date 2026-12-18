#!/usr/bin/env node
/**
 * The releases of the Foligraph packages, as ADRs "Semantic versions", "Release notes generated from Conventional
 * Commits" and "Support for the latest line only" decide them:
 *  - every released package (release-please-config.json) has a valid Semantic Versioning 2.0.0 version, and all of
 *    them the same one (the linked-versions group), which .release-please-manifest.json holds too;
 *  - release-please computes the number from the commit types: bump-minor-pre-major, so that while the version is
 *    0.x a breaking change raises MINOR; feat, fix and perf commits are listed in the notes;
 *  - each package's CHANGELOG.md has a section for its current version listing its changes; its versions are each
 *    released once, and each follows the one before by the step its notes call for;
 *  - SECURITY.md lists the line of the current version as supported, and no other;
 *  - once there are release tags (<component>-v<version>): each is a valid semantic version, no release is published
 *    on a line after a newer line started, and the notes of the latest release name every feat, fix and perf commit
 *    since the release before.
 *
 * node scripts/check-release.mjs [root]   prints every problem and exits 1 when there is one.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The regular expression semver.org publishes for a version. */
export const SEMVER =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

const parse = (v) => {
  const m = String(v).match(SEMVER);
  return m ? { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: m[4] ?? null } : null;
};

/** A release's line: MAJOR.x from 1.0.0 on, 0.MINOR.x before. */
export function lineOf(version) {
  const v = parse(version);
  return v.major > 0 ? `${v.major}.x` : `0.${v.minor}.x`;
}

const BREAKING = /^#{2,4} .*(breaking|removed)|^[-*] \*\*BREAKING|BREAKING CHANGE/im;
const MINOR = /^#{2,4} .*(features|added|deprecat)/im;

/** The step a release's notes call for after `previous`: 'major', 'minor' or 'patch' (MINOR for a break while 0.x). */
export function bumpFor(previous, notes) {
  const v = parse(previous);
  if (BREAKING.test(notes)) return v.major === 0 ? 'minor' : 'major';
  return MINOR.test(notes) ? 'minor' : 'patch';
}

/** The version a release's notes call for after `previous`. */
export function nextVersion(previous, notes) {
  const v = parse(previous);
  const step = bumpFor(previous, notes);
  return step === 'major' ? `${v.major + 1}.0.0` : step === 'minor' ? `${v.major}.${v.minor + 1}.0` : `${v.major}.${v.minor}.${v.patch + 1}`;
}

/** The sections of a CHANGELOG.md, newest first: [{ version, notes }]. */
export function changelogSections(text) {
  const parts = text.split(/^## /m).slice(1);
  return parts.map((p) => {
    const heading = p.split('\n')[0];
    const version = (heading.match(/\[?v?(\d+\.\d+\.\d+[^\]\s)]*)/) ?? [])[1] ?? heading.trim();
    return { version, notes: p.slice(heading.length + 1) };
  });
}

/** The problems of one CHANGELOG.md whose package is at `version`. */
export function changelogProblems(text, version) {
  const problems = [];
  const sections = changelogSections(text);
  if (!sections.length) return [`has no release section`];
  if (sections[0].version !== version) problems.push(`its newest section is ${sections[0].version}, the package is at ${version}`);
  if (!/^\s*[-*] \S/m.test(sections[0].notes)) problems.push(`the section of ${sections[0].version} lists no change`);
  const seen = new Set();
  for (const s of sections) {
    if (!parse(s.version)) problems.push(`${s.version} is not a semantic version`);
    if (seen.has(s.version)) problems.push(`${s.version} is released twice`);
    seen.add(s.version);
  }
  const ordered = [...sections].reverse().filter((s) => parse(s.version) && !parse(s.version).pre);
  for (let i = 1; i < ordered.length; i++) {
    const [prev, cur] = [ordered[i - 1], ordered[i]];
    if (cur.version === '1.0.0' && parse(prev.version).major === 0) continue; // 1.0.0 is declared, not computed
    const expected = nextVersion(prev.version, cur.notes);
    if (cur.version !== expected) problems.push(`${cur.version}: its notes call for a ${bumpFor(prev.version, cur.notes)} release after ${prev.version}, so ${expected}`);
  }
  return problems;
}

/** The lines SECURITY.md lists as supported (rows such as | 0.1.x | ✅ |). */
export function supportedLines(securityMd) {
  return securityMd
    .split('\n')
    .map((row) => row.match(/^\|\s*v?(\d+(?:\.\d+)?\.x)\s*\|\s*(?:✅|:white_check_mark:|yes)/i))
    .filter(Boolean)
    .map((m) => m[1]);
}

/**
 * Support problems: SECURITY.md lists exactly the line of `current` as supported, and no release (a list of
 * { version, date }) was published on a line after the next newer line had its first release.
 */
export function supportProblems(securityMd, current, releases = []) {
  const problems = [];
  const supported = supportedLines(securityMd);
  if (supported.join() !== lineOf(current)) problems.push(`SECURITY.md supports ${supported.join(', ') || 'nothing'}; only the newest line, ${lineOf(current)}, is`);
  const firsts = new Map();
  for (const r of releases) if (!firsts.has(lineOf(r.version)) || r.date < firsts.get(lineOf(r.version))) firsts.set(lineOf(r.version), r.date);
  const rank = (line) => line.split('.').map((n) => (n === 'x' ? 0 : Number(n)));
  const lines = [...firsts.keys()].sort((a, b) => rank(a)[0] - rank(b)[0] || rank(a)[1] - rank(b)[1]);
  lines.forEach((line, i) => {
    const newer = lines[i + 1];
    if (!newer) return;
    for (const r of releases) if (lineOf(r.version) === line && r.date > firsts.get(newer)) problems.push(`${r.version}: released on ${line} after ${newer} started`);
  });
  return problems;
}

/** The feat, fix and perf commits ({ sha, subject }) the notes do not name, by pull request number or short SHA. */
export function missingFromNotes(commits, notes) {
  return commits
    .filter((c) => /^(feat|fix|perf)(\([^)]*\))?!?: /.test(c.subject))
    .filter((c) => {
      const pr = c.subject.match(/\(#(\d+)\)$/);
      return !(pr ? new RegExp(`#${pr[1]}\\b`).test(notes) : notes.includes(c.sha.slice(0, 7)));
    });
}

/** Release tags (<component>-v<version>) that are not a known component and a valid semantic version, or repeat one. */
export function tagProblems(tags, components) {
  const problems = [];
  const seen = new Set();
  for (const tag of tags) {
    const m = tag.match(/^(.+)-v(.+)$/);
    if (!m || !components.includes(m[1]) || !parse(m[2])) problems.push(`${tag}: not <component>-v<semantic version>`);
    else if (seen.has(`${m[1]}@${m[2].replace(/\+.*$/, '')}`)) problems.push(`${tag}: released twice`);
    else seen.add(`${m[1]}@${m[2].replace(/\+.*$/, '')}`);
  }
  return problems;
}

const git = (root, ...args) => {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return '';
  }
};

/** Every problem of the releases of the repository at root. */
export function releaseProblems(root) {
  root = resolve(root);
  const problems = [];
  const config = JSON.parse(readFileSync(join(root, 'release-please-config.json'), 'utf8'));
  const manifest = JSON.parse(readFileSync(join(root, '.release-please-manifest.json'), 'utf8'));
  if (config['bump-minor-pre-major'] !== true) problems.push('release-please-config.json: a breaking change before 1.0.0 must raise MINOR (bump-minor-pre-major)');
  const visible = (config['changelog-sections'] ?? []).filter((s) => !s.hidden).map((s) => s.type);
  for (const t of ['feat', 'fix', 'perf']) if (!visible.includes(t)) problems.push(`release-please-config.json: ${t} commits are not in the notes`);
  const dirs = Object.keys(config.packages ?? {});
  const components = dirs.map((d) => config.packages[d].component);
  const linked = (config.plugins ?? []).find((p) => p.type === 'linked-versions');
  const missing = components.filter((c) => !linked?.components?.includes(c));
  if (missing.length) problems.push(`release-please-config.json: ${missing.join(', ')} not in the linked-versions group`);
  const versions = new Set();
  for (const dir of dirs) {
    const pkg = JSON.parse(readFileSync(join(root, dir, 'package.json'), 'utf8'));
    versions.add(pkg.version);
    if (!parse(pkg.version)) problems.push(`${dir}: ${pkg.version} is not a semantic version`);
    if (manifest[dir] !== pkg.version) problems.push(`${dir}: package.json says ${pkg.version}, .release-please-manifest.json ${manifest[dir]}`);
    const log = join(root, dir, 'CHANGELOG.md');
    if (!existsSync(log)) problems.push(`${dir}: has no CHANGELOG.md`);
    else problems.push(...changelogProblems(readFileSync(log, 'utf8'), pkg.version).map((p) => `${dir}/CHANGELOG.md: ${p}`));
  }
  if (versions.size > 1) problems.push(`the released packages do not share one version: ${[...versions].join(', ')}`);
  const current = [...versions][0];
  const tags = git(root, 'tag', '--list', '*-v*').split('\n').filter(Boolean);
  problems.push(...tagProblems(tags, components));
  const releases = tags
    .map((t) => ({ tag: t, version: t.replace(/^.+-v/, ''), date: git(root, 'log', '-1', '--format=%cI', t) }))
    .filter((r) => parse(r.version) && !parse(r.version).pre);
  const security = existsSync(join(root, 'SECURITY.md')) ? readFileSync(join(root, 'SECURITY.md'), 'utf8') : '';
  if (!security) problems.push('there is no SECURITY.md');
  problems.push(...supportProblems(security, current, releases));
  for (const dir of dirs) {
    const component = config.packages[dir].component;
    const own = releases.filter((r) => r.tag.startsWith(`${component}-v`)).sort((a, b) => (a.date < b.date ? 1 : -1));
    if (!own.length) continue;
    const range = own[1] ? `${own[1].tag}..${own[0].tag}` : own[0].tag;
    const commits = git(root, 'log', '--format=%H%x09%s', range, '--', dir)
      .split('\n')
      .filter(Boolean)
      .map((l) => ({ sha: l.split('\t')[0], subject: l.split('\t')[1] }));
    const section = changelogSections(readFileSync(join(root, dir, 'CHANGELOG.md'), 'utf8')).find((s) => s.version === own[0].version);
    for (const c of missingFromNotes(commits, section?.notes ?? ''))
      problems.push(`${own[0].tag}: the notes do not name ${c.sha.slice(0, 7)} ${c.subject}`);
  }
  return problems;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
  const problems = releaseProblems(root);
  for (const p of problems) console.log(p);
  console.log(problems.length ? `${problems.length} release problems` : 'versions, changelogs, tags and SECURITY.md agree');
  process.exit(problems.length ? 1 : 0);
}
