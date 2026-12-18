/**
 * The front ends' stack (ADR "Built with React"): React is the only UI framework of the repository, the JavaScript
 * a page loads is measured as the fe-js-budget sensor measures it, and a major near its end of support is found
 * as the fe-framework-support sensor finds it.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error a plain ES module of the sensors, without types
import { endOfSupport, firstLoadBytes, firstLoadScripts, otherUiFrameworks, packageJsons } from '../sensors/fe-lib.mjs';
// @ts-expect-error a plain ES module of the sensors, without types
import { ROOT } from '../sensors/lib.mjs';

const temp: string[] = [];
afterEach(() => {
  for (const dir of temp.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), 'foligraph-frontend-'));
  temp.push(dir);
  return dir;
};

describe('only React', () => {
  it('no package.json of the repository declares a UI framework other than React', () => {
    const files: string[] = packageJsons(ROOT);
    expect(files).toEqual(expect.arrayContaining(['package.json', 'apps/studio/package.json', 'apps/website/package.json', 'packages/core/package.json']));
    const others = files.flatMap((f) => otherUiFrameworks(JSON.parse(readFileSync(join(ROOT, f), 'utf8'))).map((name: string) => `${f}: ${name}`));
    expect(others).toEqual([]);
  });

  it('both front ends are built with React 19 and Next.js 16', () => {
    for (const app of ['studio', 'website']) {
      const pkg = JSON.parse(readFileSync(join(ROOT, 'apps', app, 'package.json'), 'utf8'));
      expect(pkg.dependencies).toMatchObject({ react: expect.stringMatching(/^\^19\./), 'react-dom': expect.stringMatching(/^\^19\./), next: expect.stringMatching(/^\^16\./) });
    }
  });

  it('refuses a package.json that adds Vue beside React, naming the package', () => {
    const pkg = { dependencies: { react: '^19.0.0', vue: '^3.5.0' }, devDependencies: { '@sveltejs/kit': '^2.0.0' } };
    expect(otherUiFrameworks(pkg)).toEqual(['vue', '@sveltejs/kit']);
    expect(otherUiFrameworks({ dependencies: { react: '^19.0.0', next: '^15.1.0' } })).toEqual([]);
  });
});

describe('the JavaScript a page loads', () => {
  it('counts the scripts of the first view, not the noModule polyfills a modern browser skips', () => {
    const html = '<script src="/_next/a.js" async=""></script><script src="/_next/polyfills.js" noModule=""></script><script src="/_next/b.js"></script><script src="/_next/a.js"></script>';
    expect(firstLoadScripts(html)).toEqual(['/_next/a.js', '/_next/b.js']);
  });

  it('measures a route that loads 200,000 B of JavaScript that does not compress as over 200 KB, over the website\'s budget of 150 KB', () => {
    const out = tempDir();
    mkdirSync(join(out, '_next'), { recursive: true });
    mkdirSync(join(out, 'pricing'), { recursive: true });
    // Random bytes do not compress: what is written is what is sent, 200,000 B.
    const heavy = Buffer.from(Array.from({ length: 200_000 }, () => Math.floor(Math.random() * 256)));
    const size = gzipSync(heavy, { level: 9 }).length;
    writeFileSync(join(out, '_next/heavy.js'), heavy);
    writeFileSync(join(out, '_next/small.js'), 'console.log(1)');
    writeFileSync(join(out, 'index.html'), '<script src="/_next/small.js"></script>');
    writeFileSync(join(out, 'pricing/index.html'), '<script src="/_next/small.js"></script><script src="/_next/heavy.js"></script>');
    const pages = firstLoadBytes(out);
    expect(pages.map((p: { page: string }) => p.page)).toEqual(['/', '/pricing/']);
    const pricing = pages.find((p: { page: string }) => p.page === '/pricing/');
    expect(pricing.bytes).toBe(size + gzipSync(Buffer.from('console.log(1)'), { level: 9 }).length);
    expect(pricing.bytes).toBeGreaterThan(200_000);
    expect(pricing.bytes).toBeGreaterThan(150_000);
  });
});

describe('end of support', () => {
  // endoflife.date's /api/nextjs.json, cut to the cycles that matter.
  const nextjs = [
    { cycle: '16', eol: '2027-10-22' },
    { cycle: '15', eol: '2027-01-31' },
    { cycle: '14', eol: '2025-10-26' },
  ];

  it('finds Next.js 15 ending on 2027-01-31, 44 days after 2026-12-18: within 180 days', () => {
    const end = endOfSupport(nextjs, '15', new Date('2026-12-18T10:00:00Z'));
    expect(end).toEqual({ eol: '2027-01-31', daysLeft: 44 });
    expect(end.daysLeft).toBeLessThan(180);
  });

  it('finds Next.js 16 with 308 days left, a cycle with no end announced, and a cycle not listed', () => {
    expect(endOfSupport(nextjs, '16', new Date('2026-12-18T10:00:00Z'))).toEqual({ eol: '2027-10-22', daysLeft: 308 });
    expect(endOfSupport([{ cycle: '19', eol: false }], '19')).toEqual({ eol: null, daysLeft: null });
    expect(endOfSupport(nextjs, '13')).toBeNull();
  });
});
