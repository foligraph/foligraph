import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

export const FIXTURE = resolve(__dirname, '../../../fixtures/acme-content');

export function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function configure(dir: string) {
  git(dir, 'config', 'user.name', 'Test Editor');
  git(dir, 'config', 'user.email', 'editor@example.com');
  git(dir, 'config', 'commit.gpgsign', 'false');
  git(dir, 'config', 'tag.gpgsign', 'false');
  git(dir, 'config', 'core.hooksPath', '/dev/null');
}

/** A bare "origin" and a clone with the acme fixture committed and pushed on main. */
export function makeRepo(): { dir: string; origin: string; work: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'foligraph-helper-'));
  const origin = join(dir, 'origin.git');
  const work = join(dir, 'work');
  execFileSync('git', ['init', '-q', '--bare', origin]);
  git(origin, 'symbolic-ref', 'HEAD', 'refs/heads/main');
  execFileSync('git', ['clone', '-q', origin, work], { stdio: 'ignore' });
  configure(work);
  git(work, 'checkout', '-q', '-b', 'main');
  cpSync(FIXTURE, work, { recursive: true });
  git(work, 'add', '-A');
  git(work, 'commit', '-q', '-m', 'Initial content');
  git(work, 'push', '-q', '-u', 'origin', 'main');
  return { dir, origin, work, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

/** A plain copy of the fixture (no git). */
export function copyFixture(): { dir: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'foligraph-fixture-'));
  cpSync(FIXTURE, dir, { recursive: true });
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
