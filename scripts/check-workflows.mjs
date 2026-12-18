#!/usr/bin/env node
/**
 * Checks the GitHub workflows of the repository (.github/workflows) and those Foligraph gives to content
 * repositories (templates/github/workflows) against the ADRs of the pipeline and the supply chain:
 *  - pinning: every action is used by a full 40-character commit SHA with its version in a comment, an image by
 *    its sha256 digest; nothing downloaded in a run step is piped into a shell or used without a checksum;
 *  - jobs: every job a job needs exists; ci.yml ends in the gate job ci, which runs always, needs every other job
 *    and fails unless all of them succeeded (or were skipped on a push to main of a tree a pull request passed);
 *    its test job stops after at most 10 minutes;
 *  - installs: pnpm installs the committed lockfile (--frozen-lockfile), never changes it;
 *  - credentials: no cloud key or npm token is stored: clouds are reached with role-to-assume through GitHub's OIDC
 *    token, and npm through trusted publishing, which needs id-token: write;
 *  - publishing: only release.yml publishes, and only the tarballs packed by an earlier job, with --provenance.
 *
 * node scripts/check-workflows.mjs [root]   prints every problem and exits 1 when there is one.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseYaml } from './lib/yaml.mjs';

export const WORKFLOW_DIRS = ['.github/workflows', 'templates/github/workflows'];
export const TEST_JOB_MINUTES = 10;

/** The workflow files under the folders given: [{ file, text, doc }]. */
export function loadWorkflows(root, dirs = WORKFLOW_DIRS) {
  const out = [];
  for (const dir of dirs) {
    if (!existsSync(join(root, dir))) continue;
    for (const name of readdirSync(join(root, dir)).sort()) {
      if (!/\.ya?ml$/.test(name)) continue;
      const file = `${dir}/${name}`;
      const text = readFileSync(join(root, file), 'utf8');
      out.push({ file, text, doc: parseYaml(text) });
    }
  }
  return out;
}

const jobsOf = (wf) => Object.entries(wf.doc?.jobs ?? {});
const stepsOf = (job) => (Array.isArray(job.steps) ? job.steps : []);
const needsOf = (job) => (job.needs == null ? [] : Array.isArray(job.needs) ? job.needs : [job.needs]).map(String);
const permission = (perms, scope) => (perms === 'write-all' ? 'write' : perms && typeof perms === 'object' ? perms[scope] : undefined);

/** Every action, reusable workflow and image a workflow uses is pinned; downloads are checked. */
export function pinningProblems(workflows) {
  const problems = [];
  for (const wf of workflows) {
    const lines = wf.text.split('\n');
    for (const [id, job] of jobsOf(wf)) {
      const uses = [...(job.uses ? [job.uses] : []), ...stepsOf(job).map((s) => s.uses).filter(Boolean)];
      for (const u of uses.map(String)) {
        const say = (message) => problems.push({ file: wf.file, job: id, message: `${u}: ${message}` });
        if (u.startsWith('./')) continue;
        if (u.startsWith('docker://')) {
          if (!/@sha256:[0-9a-f]{64}$/.test(u)) say('an image not pinned by its sha256 digest');
          continue;
        }
        if (!/^[^@\s]+@[0-9a-f]{40}$/.test(u)) {
          say('not pinned to a full commit SHA');
          continue;
        }
        const line = lines.find((l) => l.includes(u));
        if (!/#\s*v?\d+(\.\d+)*/.test(line ?? '')) say('pinned without its version in a comment (# vX.Y.Z)');
      }
      for (const step of stepsOf(job)) {
        const run = typeof step.run === 'string' ? step.run : '';
        if (/\b(curl|wget)\b[^\n]*\|\s*(sudo\s+)?(ba|z)?sh\b/.test(run))
          problems.push({ file: wf.file, job: id, message: 'a download piped into a shell' });
        else if (/\b(curl|wget)\b/.test(run) && !/sha256sum|shasum -a 256/.test(run))
          problems.push({ file: wf.file, job: id, message: 'a download not checked against a sha256 checksum in the same step' });
      }
    }
  }
  return problems;
}

/** Every job a job needs exists in its workflow. */
export function needsProblems(workflows) {
  const problems = [];
  for (const wf of workflows) {
    const ids = new Set(jobsOf(wf).map(([id]) => id));
    for (const [id, job] of jobsOf(wf))
      for (const n of needsOf(job)) if (!ids.has(n)) problems.push({ file: wf.file, job: id, message: `needs "${n}", which is not a job of the workflow` });
  }
  return problems;
}

/** ci.yml ends in the gate job ci (always, every other job, all succeeded) and its test job has its time limit. */
export function gateProblems(ci) {
  if (!ci) return [{ file: '.github/workflows/ci.yml', job: '', message: 'the pull-request workflow ci.yml is missing' }];
  const say = (job, message) => ({ file: ci.file, job, message });
  const problems = [];
  const on = ci.doc?.on ?? {};
  if (!(typeof on === 'object' && 'pull_request' in on) && on !== 'pull_request') problems.push(say('', 'ci.yml does not run on pull requests'));
  if (on && typeof on === 'object' && on.pull_request && (on.pull_request.branches || on.pull_request['branches-ignore'] || on.pull_request.paths))
    problems.push(say('', 'ci.yml leaves out some pull requests (branches or paths filter)'));
  const jobs = jobsOf(ci);
  const gate = ci.doc?.jobs?.ci;
  if (!gate) return [...problems, say('ci', 'there is no gate job "ci"')];
  if (!/always\(\)/.test(String(gate.if ?? ''))) problems.push(say('ci', 'the gate does not run when a job it needs failed (if: always())'));
  const others = jobs.map(([id]) => id).filter((id) => id !== 'ci');
  const missing = others.filter((id) => !needsOf(gate).includes(id));
  if (missing.length) problems.push(say('ci', `the gate does not need ${missing.join(', ')}`));
  const runs = stepsOf(gate).map((s) => `${s.run ?? ''} ${JSON.stringify(s.env ?? {})}`).join('\n');
  if (!/needs\.\*\.result/.test(runs) || !/success/.test(runs)) problems.push(say('ci', 'the gate does not fail unless every job it needs succeeded'));
  const tests = jobs.filter(([, job]) => stepsOf(job).some((s) => /\bvitest\b/.test(String(s.run ?? ''))));
  if (!tests.length) problems.push(say('', 'no job runs the tests (vitest)'));
  for (const [id, job] of tests) {
    const limit = Number(job['timeout-minutes']);
    if (!(limit > 0 && limit <= TEST_JOB_MINUTES)) problems.push(say(id, `the test job has no timeout-minutes of at most ${TEST_JOB_MINUTES}`));
  }
  if (!jobs.some(([, job]) => stepsOf(job).some((s) => /\bactionlint\b/.test(String(s.run ?? ''))))) problems.push(say('', 'no job runs actionlint'));
  return problems;
}

/** pnpm installs only the committed lockfile, and nothing changes the dependencies in a workflow. */
export function installProblems(workflows) {
  const problems = [];
  for (const wf of workflows)
    for (const [id, job] of jobsOf(wf))
      for (const step of stepsOf(job)) {
        const run = String(step.run ?? '');
        for (const m of run.matchAll(/\bpnpm\s+(install|i)\b[^\n;&|]*/g))
          if (!/--frozen-lockfile/.test(m[0])) problems.push({ file: wf.file, job: id, message: `"${m[0].trim()}" may change the lockfile (--frozen-lockfile)` });
        if (/\bpnpm\s+(add|update|up)\b/.test(run)) problems.push({ file: wf.file, job: id, message: 'a workflow changes the dependencies' });
      }
  return problems;
}

const KEY_INPUTS = ['aws-access-key-id', 'aws-secret-access-key', 'aws-session-token', 'credentials_json', 'creds', 'client-secret'];
const KEY_SECRETS = /secrets\.(AWS_[A-Z_]*|NPM_TOKEN|NODE_AUTH_TOKEN|AZURE_[A-Z_]*|GCP_[A-Z_]*|GOOGLE_[A-Z_]*)/;

/** No stored cloud key or npm token; OIDC (id-token: write) where a job reaches AWS or publishes to npm. */
export function credentialProblems(workflows) {
  const problems = [];
  for (const wf of workflows) {
    const m = wf.text.match(new RegExp(KEY_SECRETS.source, 'g'));
    for (const s of new Set(m ?? [])) problems.push({ file: wf.file, job: '', message: `uses the stored credential ${s}` });
    for (const [id, job] of jobsOf(wf)) {
      const oidc = permission(job.permissions ?? wf.doc.permissions, 'id-token') === 'write';
      for (const step of stepsOf(job)) {
        const say = (message) => problems.push({ file: wf.file, job: id, message });
        for (const k of KEY_INPUTS) if (step.with && k in step.with) say(`passes a stored key as ${k}`);
        if (step.env && 'NODE_AUTH_TOKEN' in step.env) say('passes an npm token (NODE_AUTH_TOKEN)');
        if (/configure-aws-credentials/.test(String(step.uses ?? ''))) {
          if (!step.with?.['role-to-assume']) say('signs in to AWS without role-to-assume');
          if (!oidc) say('signs in to AWS without id-token: write');
        }
        if (/\bnpm\s+publish\b/.test(String(step.run ?? '')) && !oidc) say('publishes to npm without id-token: write (trusted publishing)');
      }
    }
  }
  return problems;
}

const BUILDS = /\b(pnpm\s+(install|i|build|pack|run|-r)|npm\s+(ci|install|run|pack)|tsc|next\s+build)\b/;

/** Only release.yml publishes, and only tarballs an earlier job packed, with provenance. */
export function publishProblems(workflows) {
  const problems = [];
  for (const wf of workflows)
    for (const [id, job] of jobsOf(wf)) {
      const steps = stepsOf(job);
      const publishing = steps.filter((s) => /\b(npm|pnpm|yarn)\s+publish\b/.test(String(s.run ?? '')));
      if (!publishing.length) continue;
      const say = (message) => problems.push({ file: wf.file, job: id, message });
      if (!wf.file.endsWith('/release.yml')) say('publishes outside release.yml');
      for (const s of publishing) {
        const run = String(s.run);
        if (/\b(pnpm|yarn)\s+publish\b/.test(run)) say('publishes from the source folder (pnpm or yarn publish), not the packed tarball');
        for (const m of run.matchAll(/\bnpm\s+publish\b([^\n]*)/g)) {
          const target = m[1].trim().split(/\s+/).find((a) => !a.startsWith('-'));
          if (!target || !/(\.tgz|\/)/.test(target)) say('runs npm publish on a folder instead of a packed tarball');
          if (!/--provenance\b/.test(m[1])) say('publishes without --provenance');
        }
      }
      if (steps.some((s) => BUILDS.test(String(s.run ?? '')))) say('builds, installs or packs in the job that publishes');
      if (steps.some((s) => /actions\/checkout/.test(String(s.uses ?? '')))) say('checks the sources out in the job that publishes');
      if (!needsOf(job).length || !steps.some((s) => /actions\/download-artifact/.test(String(s.uses ?? ''))))
        say('does not publish the artifact of the job that packed it (needs and download-artifact)');
    }
  return problems;
}

/** Every problem of the workflows of the repository at root. */
export function checkWorkflows(root) {
  const workflows = loadWorkflows(root);
  const ci = workflows.find((w) => w.file === '.github/workflows/ci.yml');
  return [
    ...pinningProblems(workflows),
    ...needsProblems(workflows),
    ...gateProblems(ci),
    ...installProblems(workflows),
    ...credentialProblems(workflows),
    ...publishProblems(workflows),
  ];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..'));
  const problems = checkWorkflows(root);
  for (const p of problems) console.log(`${p.file}${p.job ? ` (job ${p.job})` : ''}: ${p.message}`);
  console.log(problems.length ? `${problems.length} workflow problems` : `${loadWorkflows(root).length} workflows, no problems`);
  process.exit(problems.length ? 1 : 0);
}
