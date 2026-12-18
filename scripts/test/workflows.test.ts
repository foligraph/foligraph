import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  checkWorkflows,
  credentialProblems,
  gateProblems,
  installProblems,
  loadWorkflows,
  needsProblems,
  pinningProblems,
  publishProblems,
  // @ts-expect-error a plain ES module of the repository's scripts
} from '../check-workflows.mjs';
// @ts-expect-error a plain ES module of the repository's scripts
import { parseYaml } from '../lib/yaml.mjs';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const wf = (file: string, text: string) => ({ file, text, doc: parseYaml(text) });
const messages = (problems: { job: string; message: string }[]) => problems.map((p) => `${p.job}: ${p.message}`);

const CHECKOUT = 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1';

describe('the workflows of the repository (scripts/check-workflows.mjs)', () => {
  it('finds no problem in .github/workflows and templates/github/workflows', () => {
    const files = loadWorkflows(ROOT).map((w: { file: string }) => w.file);
    expect(files).toEqual(
      expect.arrayContaining(['.github/workflows/ci.yml', '.github/workflows/release.yml', 'templates/github/workflows/foligraph.yml']),
    );
    expect(checkWorkflows(ROOT)).toEqual([]);
  });
});

describe('actions, images and downloads pinned', () => {
  it('refuses an action used by its tag, an image by its tag and a download piped into a shell, naming each', () => {
    const problems = pinningProblems([
      wf(
        '.github/workflows/x.yml',
        `jobs:\n  build:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - uses: docker://alpine:3.20\n      - run: curl -fsSL https://example.com/install.sh | sh\n      - uses: ${CHECKOUT}\n`,
      ),
    ]);
    expect(messages(problems)).toEqual([
      'build: actions/checkout@v4: not pinned to a full commit SHA',
      'build: docker://alpine:3.20: an image not pinned by its sha256 digest',
      'build: a download piped into a shell',
    ]);
  });

  it('asks for the version beside the SHA, and a checksum for a download', () => {
    const problems = pinningProblems([
      wf(
        't.yml',
        'jobs:\n  a:\n    steps:\n      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce\n      - run: curl -fsSLo tool.tgz https://example.com/tool.tgz\n      - run: |\n          curl -fsSLo t.tgz https://example.com/t.tgz\n          echo "abc  t.tgz" | sha256sum -c\n',
      ),
    ]);
    expect(messages(problems)).toEqual([
      'a: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce: pinned without its version in a comment (# vX.Y.Z)',
      'a: a download not checked against a sha256 checksum in the same step',
    ]);
  });
});

describe('the gate job of ci.yml', () => {
  const ci = (jobs: string) => wf('.github/workflows/ci.yml', `on:\n  pull_request:\njobs:\n${jobs}`);
  const TEST = '  test:\n    timeout-minutes: 10\n    steps:\n      - run: npx vitest run\n  lint:\n    steps:\n      - run: go run github.com/rhysd/actionlint/cmd/actionlint@v1.7.12\n';
  const GATE = (needs: string, cond = 'always()') =>
    `  ci:\n    needs: [${needs}]\n    if: ${cond}\n    steps:\n      - env:\n          RESULTS: \${{ toJSON(needs.*.result) }}\n        run: echo "$RESULTS" | jq -e 'all(.[]; . == "success")'\n`;

  it('passes a gate that runs always, needs every other job and requires all of them to succeed', () => {
    expect(gateProblems(ci(TEST + GATE('test, lint')))).toEqual([]);
  });

  it('refuses a gate that leaves a job out or is skipped when a job fails', () => {
    expect(messages(gateProblems(ci(TEST + GATE('test', 'success()'))))).toEqual([
      'ci: the gate does not run when a job it needs failed (if: always())',
      'ci: the gate does not need lint',
    ]);
  });

  it('refuses a test job without a time limit of at most 10 minutes', () => {
    expect(messages(gateProblems(ci(TEST.replace('timeout-minutes: 10', 'timeout-minutes: 30') + GATE('test, lint'))))).toEqual([
      'test: the test job has no timeout-minutes of at most 10',
    ]);
  });

  it('refuses a job that needs a job the workflow does not have, naming the file and the job', () => {
    const problems = needsProblems([wf('.github/workflows/ci.yml', 'jobs:\n  test:\n    steps: []\n  deploy:\n    needs: [tests]\n    steps: []\n')]);
    expect(problems).toEqual([{ file: '.github/workflows/ci.yml', job: 'deploy', message: 'needs "tests", which is not a job of the workflow' }]);
  });
});

describe('installs take the committed lockfile', () => {
  it('refuses a pnpm install that may change pnpm-lock.yaml, and passes one with --frozen-lockfile', () => {
    const problems = installProblems([
      wf('x.yml', 'jobs:\n  a:\n    steps:\n      - run: pnpm install\n      - run: pnpm install --frozen-lockfile\n      - run: pnpm add left-pad\n'),
    ]);
    expect(messages(problems)).toEqual(['a: "pnpm install" may change the lockfile (--frozen-lockfile)', 'a: a workflow changes the dependencies']);
  });
});

describe('no stored cloud keys, tight trust', () => {
  it('refuses a stored AWS key and an npm token, and a sign-in without OIDC', () => {
    const problems = credentialProblems([
      wf(
        '.github/workflows/deploy.yml',
        [
          'permissions:',
          '  contents: read',
          'jobs:',
          '  publish:',
          '    steps:',
          '      - uses: aws-actions/configure-aws-credentials@789683517d297d8e6dae7a179e3ab5483a61a739 # v6.3.3',
          '        with:',
          '          aws-access-key-id: ${{ secrets.AWS_ACCESS_KEY_ID }}',
          '          aws-secret-access-key: ${{ secrets.AWS_SECRET_ACCESS_KEY }}',
          '      - run: npm publish pkg.tgz --provenance',
          '        env:',
          '          NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}',
          '',
        ].join('\n'),
      ),
    ]);
    expect(messages(problems)).toEqual([
      ': uses the stored credential secrets.AWS_ACCESS_KEY_ID',
      ': uses the stored credential secrets.AWS_SECRET_ACCESS_KEY',
      ': uses the stored credential secrets.NPM_TOKEN',
      'publish: passes a stored key as aws-access-key-id',
      'publish: passes a stored key as aws-secret-access-key',
      'publish: signs in to AWS without role-to-assume',
      'publish: signs in to AWS without id-token: write',
      'publish: passes an npm token (NODE_AUTH_TOKEN)',
      'publish: publishes to npm without id-token: write (trusted publishing)',
    ]);
  });

  it('gives the OIDC token only to the jobs of the content-repository template that reach AWS, each with a role to assume', () => {
    const [template] = loadWorkflows(ROOT, ['templates/github/workflows']);
    expect(template.doc.permissions).toEqual({ contents: 'read' });
    const aws = Object.entries(template.doc.jobs as Record<string, { permissions?: Record<string, string>; steps: { uses?: string; with?: Record<string, string> }[] }>).filter(
      ([, job]) => job.steps.some((s) => /configure-aws-credentials/.test(s.uses ?? '')),
    );
    expect(aws.map(([id]) => id)).toEqual(['publish', 'remove-preview', 'collect-assets']);
    for (const [, job] of aws) {
      expect(job.permissions?.['id-token']).toBe('write');
      expect(job.steps.find((s) => /configure-aws-credentials/.test(s.uses ?? ''))?.with?.['role-to-assume']).toBe('${{ vars.AWS_ROLE_ARN }}');
    }
    expect(credentialProblems([template])).toEqual([]);
  });
});

describe('the packed tarball is what is published', () => {
  it('refuses a publish job that builds and publishes its folder, without provenance, outside release.yml', () => {
    const problems = publishProblems([
      wf(
        '.github/workflows/deliver.yml',
        `jobs:\n  publish:\n    permissions:\n      id-token: write\n    steps:\n      - uses: ${CHECKOUT}\n      - run: pnpm install --frozen-lockfile && pnpm build\n      - run: npm publish --access public\n`,
      ),
    ]);
    expect(messages(problems)).toEqual([
      'publish: publishes outside release.yml',
      'publish: runs npm publish on a folder instead of a packed tarball',
      'publish: publishes without --provenance',
      'publish: builds, installs or packs in the job that publishes',
      'publish: checks the sources out in the job that publishes',
      'publish: does not publish the artifact of the job that packed it (needs and download-artifact)',
    ]);
  });

  it('publishes in release.yml the tarballs of the job pack, with provenance, through OIDC', () => {
    const release = loadWorkflows(ROOT).find((w: { file: string }) => w.file === '.github/workflows/release.yml');
    const publish = release.doc.jobs.publish;
    expect(publish.needs).toBe('pack');
    expect(publish.permissions['id-token']).toBe('write');
    expect(publish.steps.map((s: { run?: string }) => s.run ?? '').join('\n')).toContain('npm publish "release-artifacts/$tarball" --provenance');
    expect(release.doc.jobs.pack.steps.some((s: { run?: string }) => s.run === 'node scripts/pack.mjs release-artifacts')).toBe(true);
    expect(publishProblems([release])).toEqual([]);
  });
});

describe('the YAML reader of the checks (scripts/lib/yaml.mjs)', () => {
  it('reads mappings, sequences, flow collections, quoted keys, comments and block scalars', () => {
    const doc = parseYaml(
      [
        'on:',
        '  push:',
        "    branches: [main, 'change/**']",
        'jobs:',
        '  a:',
        '    with: { node-version: 26, cache: pnpm } # a comment',
        "    '@scope/pkg':",
        '      specifier: workspace:*',
        '    steps:',
        '      - uses: x@abc # v1',
        '        with:',
        '          path: "a # b"',
        '      - run: |',
        '          echo one',
        '          echo two',
        '      - plain',
        '',
      ].join('\n'),
    );
    expect(doc).toEqual({
      on: { push: { branches: ['main', 'change/**'] } },
      jobs: {
        a: {
          with: { 'node-version': 26, cache: 'pnpm' },
          '@scope/pkg': { specifier: 'workspace:*' },
          steps: [{ uses: 'x@abc', with: { path: 'a # b' } }, { run: 'echo one\necho two\n' }, 'plain'],
        },
      },
    });
  });
});
