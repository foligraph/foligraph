/**
 * Sensor repo-scorecard (fitness function "OpenSSF Scorecard"): the OpenSSF Scorecard of the repository.
 * It reads a Scorecard result file when one is given (--results <file>, as the job of scorecard.yml writes it),
 * else the public Scorecard API for the GitHub repository of the remote origin.
 *   scorecard.score                  the overall score, 0 to 10
 *   scorecard.check{name=<check>}    the score of each check (a check Scorecard could not score is left out)
 * Without a result file and without a GitHub remote, or when the API has no result for the repository,
 * it measures nothing and says why.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ROOT, writeMetrics } from './lib.mjs';

function githubRepository() {
  try {
    const url = execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    return url.match(/github\.com[:/]([^/]+\/[^/]+?)(\.git)?$/)?.[1] ?? null;
  } catch {
    return null;
  }
}

async function readResult() {
  const i = process.argv.indexOf('--results');
  const file = i >= 0 ? resolve(process.argv[i + 1] ?? '') : null;
  if (file) {
    if (!existsSync(file)) return { reason: `no Scorecard result at ${file}` };
    return { result: JSON.parse(readFileSync(file, 'utf8')) };
  }
  const repo = githubRepository();
  if (!repo) return { reason: 'the repository has no GitHub remote (git remote get-url origin)' };
  try {
    const res = await fetch(`https://api.securityscorecards.dev/projects/github.com/${repo}`, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return { reason: `the Scorecard API has no result for ${repo} (HTTP ${res.status})` };
    return { result: await res.json() };
  } catch (e) {
    return { reason: `the Scorecard API could not be reached: ${e.message}` };
  }
}

const { result, reason } = await readResult();
if (!result) {
  console.log(`repo-scorecard measures nothing: ${reason}`);
  writeMetrics('repo-scorecard', []);
} else {
  const checks = (result.checks ?? []).filter((c) => typeof c.score === 'number' && c.score >= 0);
  writeMetrics('repo-scorecard', [
    { metric: 'scorecard.score', value: result.score },
    ...checks.map((c) => ({ metric: 'scorecard.check', value: c.score, labels: { name: c.name } })),
  ]);
}
