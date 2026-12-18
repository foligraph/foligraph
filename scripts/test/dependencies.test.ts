import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error a plain ES module of the repository's scripts
import { decide, renovateProblems } from '../check-renovate.mjs';
// @ts-expect-error a plain ES module of the repository's scripts
import { lockfileProblems } from '../check-lockfile.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const renovate = () => JSON.parse(readFileSync(join(ROOT, 'renovate.json'), 'utf8'));

describe('Renovate merges patch and minor updates on its own (renovate.json)', () => {
  it('merges a minor update of a stable package once it is 3 days old, and leaves a major one labelled for a person', () => {
    const config = renovate();
    expect(decide(config, { depName: 'marked', currentVersion: '15.0.12', updateType: 'minor', ageDays: 2 })).toMatchObject({ automerge: false, pending: true });
    expect(decide(config, { depName: 'marked', currentVersion: '15.0.12', updateType: 'minor', ageDays: 3 })).toMatchObject({
      automerge: true,
      labels: ['dependencies'],
    });
    expect(decide(config, { depName: 'marked', currentVersion: '15.0.12', updateType: 'major', ageDays: 3 })).toMatchObject({
      automerge: false,
      labels: ['dependencies', 'major-update'],
    });
  });

  it('leaves every update of a 0.x package for a person, and never touches the workspace packages', () => {
    const config = renovate();
    for (const updateType of ['patch', 'minor'])
      expect(decide(config, { depName: 'esbuild', currentVersion: '0.24.2', updateType, ageDays: 10 })).toMatchObject({
        automerge: false,
        labels: ['dependencies', 'pre-1.0'],
      });
    expect(decide(config, { depName: '@foligraph/core', currentVersion: '0.1.0', updateType: 'minor', ageDays: 10 }).enabled).toBe(false);
  });

  it('never skips the checks: an update merges only through its pull request, once the required checks passed', () => {
    const config = renovate();
    const automerging = config.packageRules.filter((r: { automerge?: boolean }) => r.automerge);
    expect(automerging.length).toBeGreaterThan(0);
    for (const rule of automerging) expect(rule).toMatchObject({ automergeType: 'pr', platformAutomerge: true });
    expect(JSON.stringify(config)).not.toContain('ignoreTests');
    expect(renovateProblems(config)).toEqual([]);
  });

  it('finds an automerge rule that reaches majors or 0.x packages, a shorter release age and no weekly lockfile refresh', () => {
    const problems = renovateProblems({
      labels: ['dependencies'],
      minimumReleaseAge: '1 day',
      packageRules: [{ matchUpdateTypes: ['minor', 'major'], automerge: true, ignoreTests: true }],
    });
    expect(problems).toEqual(
      expect.arrayContaining([
        'minimumReleaseAge is not 3 days',
        'an automerge skips the checks (ignoreTests)',
        'an automerge rule reaches past patch and minor updates: ["minor","major"]',
        'an automerge rule reaches 0.x packages (matchCurrentVersion "!/^0/")',
        'lockfile maintenance does not run weekly',
        'a major update of 1.4.0, 30 days old, merges on its own',
        'a minor update of 0.24.0, 30 days old, merges on its own',
      ]),
    );
  });
});

describe('installs take the committed lockfile (scripts/check-lockfile.mjs)', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });

  /** A workspace with packages/app depending on left-pad ^1.3.0, locked as given. */
  function workspace(lock: string | null, spec = '^1.3.0'): string {
    const root = mkdtempSync(join(tmpdir(), 'foligraph-lockfile-'));
    dirs.push(root);
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: 'root', private: true }));
    writeFileSync(join(root, 'pnpm-workspace.yaml'), 'packages:\n  - packages/*\n');
    mkdirSync(join(root, 'packages/app'), { recursive: true });
    writeFileSync(join(root, 'packages/app/package.json'), JSON.stringify({ name: 'app', dependencies: { 'left-pad': spec } }));
    if (lock !== null) writeFileSync(join(root, 'pnpm-lock.yaml'), lock);
    return root;
  }
  const LOCK = "lockfileVersion: '9.0'\n\nimporters:\n\n  .: {}\n\n  packages/app:\n    dependencies:\n      left-pad:\n        specifier: ^1.3.0\n        version: 1.3.0\n";

  it('passes a lockfile that matches every manifest', () => {
    expect(lockfileProblems(workspace(LOCK))).toEqual([]);
  });

  it('fails when a manifest changed without the lockfile, naming the package, and when there is no lockfile', () => {
    expect(lockfileProblems(workspace(LOCK, '^2.0.0'))).toEqual([
      'packages/app: dependencies left-pad is ^2.0.0 in package.json and ^1.3.0 in pnpm-lock.yaml',
    ]);
    expect(lockfileProblems(workspace(null))).toEqual(['there is no pnpm-lock.yaml beside the manifests']);
  });

  it('finds the committed pnpm-lock.yaml of this repository in step with every package.json', () => {
    expect(lockfileProblems(ROOT)).toEqual([]);
  });
});
