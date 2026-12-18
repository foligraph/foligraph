#!/usr/bin/env node
/**
 * Pull requests are merged into main by squash only, and the squash commit's subject is the pull request's title
 * (ADR "Release notes generated from Conventional Commits"). release-please reads those subjects for the next
 * version and the release notes, so the title has to be a Conventional Commit: a type, an optional scope, an
 * optional ! for a breaking change, then ": " and a description.
 *
 * PR_TITLE='feat(sdk): …' node scripts/check-pr-title.mjs   exits 1, saying why, when the title is not one.
 */
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The types release-please shows (feat, fix, perf, deps, revert) and those it leaves out of the notes. */
export const TYPES = ['feat', 'fix', 'perf', 'deps', 'revert', 'docs', 'chore', 'ci', 'build', 'test', 'refactor', 'style'];

const SHAPE = /^(?<type>[a-z]+)(?:\((?<scope>[a-z0-9][a-z0-9._/-]*)\))?(?<breaking>!)?: (?<description>\S.*)$/;

/** Why the title is not a Conventional Commit, or null when it is one. */
export function titleProblem(title) {
  const m = SHAPE.exec(String(title ?? '').trim());
  if (!m) return 'the title is not "<type>(<scope>)?: <description>", e.g. "fix(cli): publish only changed views"';
  if (!TYPES.includes(m.groups.type)) return `"${m.groups.type}" is not a type: use one of ${TYPES.join(', ')}`;
  return null;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const title = process.env.PR_TITLE ?? '';
  const problem = titleProblem(title);
  if (problem) {
    console.error(`Pull request title "${title}": ${problem}. It becomes the commit on main, which the release notes are made of.`);
    process.exit(1);
  }
  console.log(`Pull request title "${title}" is a Conventional Commit`);
}
