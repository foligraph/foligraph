#!/usr/bin/env node
/**
 * Whether a push to main needs its tests run (ADR "Pipeline as code, packed once and published as packed"). On a
 * pull request, GitHub tests the pull request merged into main; when every job passed, the gate job ci keeps an
 * artifact named ci-passed-<tree> after the git tree of that commit. A push to main whose commit has the same tree
 * holds exactly the files that run tested, so its jobs are skipped and the gate passes on the record of that run.
 * Only a run of ci.yml on a pull request from this repository (not a fork, whose workflow its author can change)
 * that succeeded counts.
 *
 * node scripts/ci-tested-tree.mjs <tree>   with GITHUB_REPOSITORY and GH_TOKEN; prints the run that passed the tree
 *                                         and, under GITHUB_OUTPUT, writes tested=true when there is one.
 */
import { appendFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ARTIFACT_PREFIX = 'ci-passed-';
export const CI_WORKFLOW = '.github/workflows/ci.yml';

/** The ids of the runs the artifacts named after the tree come from, of this repository's own branches only. */
export function candidateRuns(artifacts, tree) {
  const ids = artifacts
    .filter((a) => a.name === `${ARTIFACT_PREFIX}${tree}` && !a.expired)
    .filter((a) => a.workflow_run && a.workflow_run.head_repository_id === a.workflow_run.repository_id)
    .map((a) => a.workflow_run.id);
  return [...new Set(ids)];
}

/** A run that counts: ci.yml on a pull request, finished with success. */
export const passedOnPullRequest = (run) => run.event === 'pull_request' && run.path === CI_WORKFLOW && run.conclusion === 'success';

/** The first run that passed the tree on a pull request of this repository, or null. */
export async function testedBy(tree, artifacts, runOf) {
  for (const id of candidateRuns(artifacts, tree)) {
    const run = await runOf(id);
    if (run && passedOnPullRequest(run)) return run;
  }
  return null;
}

async function main(tree) {
  const repo = process.env.GITHUB_REPOSITORY;
  const api = async (path) => {
    const res = await fetch(`https://api.github.com/repos/${repo}/${path}`, {
      headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: 'application/vnd.github+json' },
    });
    if (!res.ok) throw new Error(`GitHub answered ${res.status} to ${path}`);
    return res.json();
  };
  const { artifacts } = await api(`actions/artifacts?name=${ARTIFACT_PREFIX}${tree}&per_page=100`);
  const run = await testedBy(tree, artifacts, (id) => api(`actions/runs/${id}`));
  if (!run) return console.log(`no pull request passed tree ${tree}: every job runs`);
  console.log(`ci run ${run.id} (${run.html_url}) passed tree ${tree} on a pull request: the jobs are not run again`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, 'tested=true\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const tree = process.argv[2];
  if (!/^[0-9a-f]{40}$/.test(tree ?? '')) {
    console.error('usage: node scripts/ci-tested-tree.mjs <tree sha>');
    process.exit(2);
  }
  await main(tree);
}
