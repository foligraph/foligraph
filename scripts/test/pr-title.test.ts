import { describe, expect, it } from 'vitest';
import { titleProblem } from '../check-pr-title.mjs';

describe('the title of a pull request, the subject of its squash commit on main', () => {
  it('passes a Conventional Commit, with or without a scope and a breaking mark', () => {
    for (const t of ['feat: views by locale', 'fix(cli): publish only changed views', 'feat(sdk)!: drop the v1 reader', 'ci: add CodeQL and test a tree once', 'deps(core): ajv 8.20'])
      expect(titleProblem(t)).toBeNull();
  });

  it('refuses a title without a type, with an unknown type, or without a description', () => {
    expect(titleProblem('Add CodeQL static analysis')).toMatch(/is not "<type>/);
    expect(titleProblem('Feat: views')).toMatch(/is not "<type>/);
    expect(titleProblem('feature: views')).toBe('"feature" is not a type: use one of feat, fix, perf, deps, revert, docs, chore, ci, build, test, refactor, style');
    expect(titleProblem('fix:')).toMatch(/is not "<type>/);
    expect(titleProblem('fix(): nothing')).toMatch(/is not "<type>/);
    expect(titleProblem('')).toMatch(/is not "<type>/);
  });
});
