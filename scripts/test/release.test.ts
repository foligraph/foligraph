import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  changelogProblems,
  lineOf,
  missingFromNotes,
  nextVersion,
  releaseProblems,
  supportProblems,
  tagProblems,
  // @ts-expect-error a plain ES module of the repository's scripts
} from '../check-release.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const changelog = (...sections: [string, string][]) => `# Changelog\n\n${sections.map(([v, notes]) => `## ${v} (2026-12-18)\n\n${notes}\n`).join('\n')}`;

describe('the releases of this repository (scripts/check-release.mjs)', () => {
  it('finds the packages on one valid semantic version, each with a changelog of it, and SECURITY.md supporting its line', () => {
    expect(releaseProblems(ROOT)).toEqual([]);
  });
});

describe('semantic versions follow their notes', () => {
  it('raises MAJOR for a breaking change, MINOR for a feature and PATCH for a fix, MINOR for a break while 0.x', () => {
    expect(nextVersion('2.3.1', '### ⚠ BREAKING CHANGES\n\n* drop the old format\n')).toBe('3.0.0');
    expect(nextVersion('2.3.1', '### Features\n\n* views by tag\n')).toBe('2.4.0');
    expect(nextVersion('2.3.1', '### Bug Fixes\n\n* a typo\n')).toBe('2.3.2');
    expect(nextVersion('0.4.2', '### ⚠ BREAKING CHANGES\n\n* drop the old format\n')).toBe('0.5.0');
  });

  it('refuses a release numbered other than its notes call for: after 2.3.1 a breaking change is 3.0.0, not 2.4.0, 2.3.2 or 4.0.0', () => {
    const breaking = '### ⚠ BREAKING CHANGES\n\n* drop the old format\n';
    for (const wrong of ['2.4.0', '2.3.2', '4.0.0'])
      expect(changelogProblems(changelog([wrong, breaking], ['2.3.1', '### Bug Fixes\n\n* a fix\n']), wrong)).toEqual([
        `${wrong}: its notes call for a major release after 2.3.1, so 3.0.0`,
      ]);
    expect(changelogProblems(changelog(['3.0.0', breaking], ['2.3.1', '### Bug Fixes\n\n* a fix\n']), '3.0.0')).toEqual([]);
  });

  it('refuses a version released twice, one that is not a semantic version, and a section that lists nothing', () => {
    expect(changelogProblems(changelog(['1.0.1', '* a fix'], ['1.0.1', '* a fix']), '1.0.1')).toContain('1.0.1 is released twice');
    expect(changelogProblems(changelog(['1.02.0', '* x']), '1.02.0')).toContain('1.02.0 is not a semantic version');
    expect(changelogProblems(changelog(['1.0.0', 'Nothing.']), '1.0.0')).toEqual(['the section of 1.0.0 lists no change']);
  });
});

describe('release tags are semantic versions', () => {
  it('passes <component>-v<version> tags, and refuses a malformed tag, an unknown component and a version tagged twice', () => {
    expect(tagProblems(['core-v0.1.0', 'cli-v1.2.3-rc.1', 'studio-helper-v2.0.0'], ['core', 'cli', 'studio-helper'])).toEqual([]);
    expect(tagProblems(['cli-v1.02.0', 'release-5', 'web-v1.0.0', 'core-v1.0.0', 'core-v1.0.0+build.2'], ['core', 'cli'])).toEqual([
      'cli-v1.02.0: not <component>-v<semantic version>',
      'release-5: not <component>-v<semantic version>',
      'web-v1.0.0: not <component>-v<semantic version>',
      'core-v1.0.0+build.2: released twice',
    ]);
  });
});

describe('only the newest line is supported', () => {
  const security = (...rows: string[]) => `## Supported versions\n\n| Version | Supported |\n| --- | --- |\n${rows.join('\n')}\n`;

  it('takes a line as one MAJOR from 1.0.0 on and one MINOR before', () => {
    expect(lineOf('3.1.4')).toBe('3.x');
    expect(lineOf('0.4.2')).toBe('0.4.x');
  });

  it('passes SECURITY.md listing only 3.x when 3.x is newest, and refuses a 2.4.1 published after 3.0.0', () => {
    const releases = [
      { version: '2.4.0', date: '2026-01-01' },
      { version: '3.0.0', date: '2026-02-01' },
      { version: '2.4.1', date: '2026-03-01' },
    ];
    expect(supportProblems(security('| 3.x | ✅ |', '| 2.x | ❌ |'), '3.0.0', releases.slice(0, 2))).toEqual([]);
    expect(supportProblems(security('| 3.x | ✅ |', '| 2.x | ❌ |'), '3.0.0', releases)).toEqual(['2.4.1: released on 2.x after 3.x started']);
  });

  it('refuses SECURITY.md supporting an older line beside the newest, or not the newest one', () => {
    expect(supportProblems(security('| 3.x | ✅ |', '| 2.x | ✅ |'), '3.0.0')).toEqual(['SECURITY.md supports 3.x, 2.x; only the newest line, 3.x, is']);
    expect(supportProblems(security('| 0.1.x | ✅ |'), '0.2.0')).toEqual(['SECURITY.md supports 0.1.x; only the newest line, 0.2.x, is']);
  });
});

describe('the notes list every typed commit', () => {
  it('names the feat, fix and perf commits the notes leave out, by pull request number or short SHA', () => {
    const commits = [
      { sha: 'a1b2c3d4e5', subject: 'feat(core): views by tag (#12)' },
      { sha: 'b2c3d4e5f6', subject: 'fix: a broken link (#13)' },
      { sha: 'c3d4e5f6a7', subject: 'perf: faster planning' },
      { sha: 'd4e5f6a7b8', subject: 'chore: tidy up' },
    ];
    const notes = '### Features\n\n* views by tag ([#12](x)) ([a1b2c3d](y))\n\n### Bug Fixes\n\n* a broken link ([#13](x))\n';
    expect(missingFromNotes(commits, notes)).toEqual([{ sha: 'c3d4e5f6a7', subject: 'perf: faster planning' }]);
    expect(missingFromNotes(commits, `${notes}\n### Performance Improvements\n\n* faster planning (c3d4e5f)\n`)).toEqual([]);
  });

  describe('on a repository with release tags', () => {
    const dirs: string[] = [];
    afterEach(() => {
      for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
    });

    it('fails when a release leaves out a fix commit merged since the release before, and passes once its notes name it', () => {
      const root = mkdtempSync(join(tmpdir(), 'foligraph-release-'));
      dirs.push(root);
      const git = (...a: string[]) => execFileSync('git', a, { cwd: root, encoding: 'utf8' });
      const write = (p: string, text: string) => {
        mkdirSync(join(root, p, '..'), { recursive: true });
        writeFileSync(join(root, p), text);
      };
      git('init', '-q', '-b', 'main');
      git('config', 'user.email', 'test@example.com');
      git('config', 'user.name', 'Test');
      git('config', 'commit.gpgsign', 'false');
      git('config', 'tag.gpgsign', 'false');
      write('release-please-config.json', JSON.stringify({ 'bump-minor-pre-major': true, 'changelog-sections': [{ type: 'feat' }, { type: 'fix' }, { type: 'perf' }], packages: { 'packages/core': { component: 'core' } }, plugins: [{ type: 'linked-versions', components: ['core'] }] }));
      write('SECURITY.md', '| 0.2.x | ✅ |\n');
      write('packages/core/package.json', JSON.stringify({ name: '@ws/core', version: '0.1.0' }));
      write('.release-please-manifest.json', JSON.stringify({ 'packages/core': '0.1.0' }));
      write('packages/core/CHANGELOG.md', changelog(['0.1.0', '### Features\n\n* the first version']));
      git('add', '-A');
      git('commit', '-q', '-m', 'feat: the first version (#1)');
      git('tag', 'core-v0.1.0');
      write('packages/core/src/a.ts', 'export const a = 1;\n');
      git('add', '-A');
      git('commit', '-q', '-m', 'feat(core): views by tag (#2)');
      write('packages/core/src/b.ts', 'export const b = 1;\n');
      git('add', '-A');
      git('commit', '-q', '-m', 'fix(core): a broken link (#3)');
      write('packages/core/package.json', JSON.stringify({ name: '@ws/core', version: '0.2.0' }));
      write('.release-please-manifest.json', JSON.stringify({ 'packages/core': '0.2.0' }));
      write('packages/core/CHANGELOG.md', changelog(['0.2.0', '### Features\n\n* views by tag (#2)'], ['0.1.0', '### Features\n\n* the first version']));
      git('add', '-A');
      git('commit', '-q', '-m', 'chore: release 0.2.0');
      git('tag', 'core-v0.2.0');
      const sha = git('log', '-1', '--format=%h', 'HEAD~1').trim();
      expect(releaseProblems(root)).toEqual([`core-v0.2.0: the notes do not name ${sha} fix(core): a broken link (#3)`]);
      write('packages/core/CHANGELOG.md', changelog(['0.2.0', '### Features\n\n* views by tag (#2)\n\n### Bug Fixes\n\n* a broken link (#3)'], ['0.1.0', '### Features\n\n* the first version']));
      git('add', '-A');
      git('commit', '-q', '--amend', '--no-edit');
      git('tag', '-f', 'core-v0.2.0');
      expect(releaseProblems(root)).toEqual([]);
    });
  });
});
