import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const BIN = fileURLToPath(new URL('../dist/bin.js', import.meta.url));
const PKG = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

describe('foligraph --version', () => {
  it('prints the version the command was built and released as, and nothing else', () => {
    for (const flag of ['--version', '-v']) {
      const out = execFileSync(process.execPath, [BIN, flag], { encoding: 'utf8' });
      expect(out).toBe(`${PKG.version}\n`);
    }
    expect(PKG.version).toMatch(/^\d+\.\d+\.\d+/);
  });
});
