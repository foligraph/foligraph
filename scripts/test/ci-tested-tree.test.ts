import { describe, expect, it } from 'vitest';
import { candidateRuns, testedBy } from '../ci-tested-tree.mjs';

const TREE = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const REPO = 1;
const artifact = (id: number, opts: { tree?: string; fork?: boolean; expired?: boolean } = {}) => ({
  name: `ci-passed-${opts.tree ?? TREE}`,
  expired: opts.expired ?? false,
  workflow_run: { id, repository_id: REPO, head_repository_id: opts.fork ? 2 : REPO },
});
const run = (id: number, over: Record<string, unknown> = {}) => ({
  id,
  event: 'pull_request',
  path: '.github/workflows/ci.yml',
  conclusion: 'success',
  ...over,
});
const runs = (...list: ReturnType<typeof run>[]) => async (id: number) => list.find((r) => r.id === id) ?? null;

describe('a push to main whose tree a pull request already passed', () => {
  it('is not tested again when ci passed that very tree on a pull request of this repository', async () => {
    expect((await testedBy(TREE, [artifact(7)], runs(run(7))))?.id).toBe(7);
  });

  it('is tested again when the tree differs, the run came from a fork, failed, was not ci on a pull request, or the record expired', async () => {
    expect(await testedBy(TREE, [artifact(7, { tree: OTHER })], runs(run(7)))).toBeNull();
    expect(await testedBy(TREE, [artifact(7, { fork: true })], runs(run(7)))).toBeNull();
    expect(await testedBy(TREE, [artifact(7, { expired: true })], runs(run(7)))).toBeNull();
    expect(await testedBy(TREE, [artifact(7)], runs(run(7, { conclusion: 'failure' })))).toBeNull();
    expect(await testedBy(TREE, [artifact(7)], runs(run(7, { event: 'push' })))).toBeNull();
    expect(await testedBy(TREE, [artifact(7)], runs(run(7, { path: '.github/workflows/release.yml' })))).toBeNull();
    expect(await testedBy(TREE, [], runs())).toBeNull();
  });

  it('finds the run that passed among several records of the tree, each run asked once', () => {
    expect(candidateRuns([artifact(5), artifact(7), artifact(7), artifact(9, { fork: true })], TREE)).toEqual([5, 7]);
  });
});
