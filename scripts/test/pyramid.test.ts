import { spawnSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { isLoopback } from '../vitest/loopback-only';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));

describe('tests reach loopback only (scripts/vitest/loopback-only.ts)', () => {
  let server: Server;
  let port: number;
  beforeAll(async () => {
    server = createServer((_req, res) => res.end('local'));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(() => new Promise<void>((done) => server.close(() => done())));

  it('lets a test fetch from a server on 127.0.0.1 and on localhost', async () => {
    expect(await (await fetch(`http://127.0.0.1:${port}/`)).text()).toBe('local');
    expect(await (await fetch(`http://localhost:${port}/`)).text()).toBe('local');
  });

  it('refuses a fetch to a host that is not loopback before anything is sent', async () => {
    const error = await fetch('http://192.0.2.1/').then(
      () => null,
      (e: Error & { cause?: { code?: string; message?: string } }) => e,
    );
    expect(error?.cause?.code).toBe('ERR_TEST_NETWORK_REFUSED');
    expect(error?.cause?.message).toContain('192.0.2.1 is not loopback');
  });

  it('refuses a raw socket to a named host on the internet', async () => {
    const error = await new Promise<NodeJS.ErrnoException>((done) => {
      const socket = connect(443, 'registry.npmjs.org');
      socket.on('error', done);
      socket.on('connect', () => done(Object.assign(new Error('connected'), { code: 'CONNECTED' })));
    });
    expect(error.code).toBe('ERR_TEST_NETWORK_REFUSED');
  });

  it('tells loopback addresses from the others', () => {
    for (const host of ['localhost', '127.0.0.1', '127.1.2.3', '::1', '[::1]', '::ffff:127.0.0.1']) expect(isLoopback(host)).toBe(true);
    for (const host of ['192.0.2.1', '10.0.0.1', '::2', 'example.com', 'localhost.example.com', '128.0.0.1']) expect(isLoopback(host)).toBe(false);
  });
});

describe('the coverage floor (vitest.config.ts, coverage.thresholds)', () => {
  /** Runs Vitest with coverage on a small project in reports/tmp whose test calls `called` of src/math.ts. */
  function coverageRun(called: string[]) {
    mkdirSync(join(ROOT, 'reports/tmp'), { recursive: true });
    const dir = mkdtempSync(join(ROOT, 'reports/tmp/coverage-floor-'));
    try {
      mkdirSync(join(dir, 'src'));
      writeFileSync(
        join(dir, 'src/math.ts'),
        ['add', 'sub', 'mul', 'div'].map((f, i) => `export function ${f}(a: number, b: number) {\n  const r = a ${'+-*/'[i]} b;\n  return r;\n}\n`).join(''),
      );
      writeFileSync(
        join(dir, 'math.check.ts'),
        `import { expect, it } from 'vitest';\nimport * as m from './src/math';\nit('calls', () => {\n${called.map((f) => `  expect(typeof m.${f}(4, 2)).toBe('number');\n`).join('')}});\n`,
      );
      writeFileSync(
        join(dir, 'vitest.config.mjs'),
        `export default { test: { include: ['math.check.ts'], coverage: { provider: 'v8', include: ['src/**/*.ts'], reporter: ['text-summary'], reportsDirectory: 'coverage', thresholds: { lines: 80, functions: 80 } } } };\n`,
      );
      const r = spawnSync(process.execPath, [join(ROOT, 'node_modules/vitest/vitest.mjs'), 'run', '--coverage', '--root', dir, '--config', join(dir, 'vitest.config.mjs')], {
        cwd: dir,
        encoding: 'utf8',
        env: { ...process.env, CI: '1', NO_COLOR: '1' },
      });
      return { status: r.status, output: `${r.stdout}${r.stderr}` };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('fails a run whose tests leave the code under the floor, and passes it once the code is covered', () => {
    const half = coverageRun(['add', 'sub']);
    expect(half.status).not.toBe(0);
    expect(half.output).toMatch(/Coverage for lines \(\d+(\.\d+)?%\) does not meet global threshold \(80%\)/);
    const all = coverageRun(['add', 'sub', 'mul', 'div']);
    expect(all.output).not.toMatch(/does not meet/);
    expect(all.status).toBe(0);
  }, 60_000);
});
