import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p: string) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const json = (p: string) => JSON.parse(readFileSync(at(p), 'utf8')) as Record<string, Record<string, string>>;

describe('the Studio as it is built for release', () => {
  it('is a React and Next.js application, exported as static files, from TypeScript in strict mode', async () => {
    const pkg = json('package.json');
    expect(Object.keys(pkg.dependencies!)).toEqual(expect.arrayContaining(['next', 'react', 'react-dom']));
    expect(pkg.scripts!.build).toContain('next build');
    const config = (await import(at('next.config.mjs'))).default as { output?: string };
    expect(config.output).toBe('export');
    const ts = JSON.parse(readFileSync(at('tsconfig.json'), 'utf8')) as { compilerOptions: { strict: boolean } };
    expect(ts.compilerOptions.strict).toBe(true);
    const sources = (dir: string): string[] =>
      readdirSync(at(dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? sources(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));
    const code = ['app', 'components', 'lib'].flatMap(sources).filter((f) => /\.(m?[jt]sx?)$/.test(f));
    expect(code.length).toBeGreaterThan(20);
    expect(code.filter((f) => !/\.tsx?$/.test(f))).toEqual([]);
  });
});
