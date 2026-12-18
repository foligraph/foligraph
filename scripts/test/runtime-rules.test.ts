/**
 * Rules over the code of every package and app (not their tests):
 * - ADR "Publication follows the commit": only `foligraph publish` switches the pointer of a
 *   Publication, and only the CLI's store and the helper's asset upload talk to S3.
 * - ADR "Immutable objects, one pointer revalidated": no code keeps copies of content in a cache
 *   library or a cache server.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const SOURCE_DIRS = ['packages/*/src', 'apps/*/app', 'apps/*/lib', 'apps/*/components'];

function sources(): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) {
        if (name !== 'node_modules') walk(p);
      } else if (/\.(ts|tsx|mjs|js)$/.test(name) && !name.endsWith('.d.ts')) out.push(relative(ROOT, p));
    }
  };
  for (const pattern of SOURCE_DIRS) {
    const [top, , sub] = pattern.split('/');
    for (const pkg of readdirSync(join(ROOT, top!))) {
      const dir = join(ROOT, top!, pkg, sub!);
      try {
        if (statSync(dir).isDirectory()) walk(dir);
      } catch {
        // no such folder
      }
    }
  }
  return out.sort();
}

const read = (f: string) => readFileSync(join(ROOT, f), 'utf8');
const CACHE_LIBRARIES = /['"](ioredis|redis|@redis\/[^'"]+|iovalkey|@valkey\/[^'"]+|memjs|memcached|lru-cache|quick-lru|node-cache|keyv|@keyv\/[^'"]+|cache-manager|@isaacs\/ttlcache|flat-cache|cacache)['"]/;

describe('who writes Publications', () => {
  it('only "foligraph publish" switches the pointer of a Publication', () => {
    const files = sources();
    expect(files.length).toBeGreaterThan(50);
    const writers = files.filter((f) => /\.put\(\s*(POINTER_FILE\b|['"`][^'"`]*current\.json)/.test(read(f)));
    expect(writers).toEqual(['packages/cli/src/commands/publish.ts']);
  });

  it('only the CLI\'s store and the helper\'s asset upload talk to S3', () => {
    const s3 = sources().filter((f) => /['"]@aws-sdk\/client-s3['"]/.test(read(f)));
    expect(s3).toEqual(['packages/cli/src/store.ts', 'packages/studio-helper/src/assets.ts']);
  });
});

describe('copies of content', () => {
  it('no code imports a cache library or a cache server client, and no package depends on one', () => {
    expect(sources().filter((f) => CACHE_LIBRARIES.test(read(f)))).toEqual([]);
    const manifests = ['packages', 'apps'].flatMap((top) => readdirSync(join(ROOT, top)).map((p) => `${top}/${p}/package.json`));
    const depending = manifests.filter((m) => {
      try {
        const pkg = JSON.parse(read(m)) as Record<string, Record<string, string> | undefined>;
        const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.peerDependencies });
        return deps.some((d) => CACHE_LIBRARIES.test(`'${d}'`));
      } catch {
        return false;
      }
    });
    expect(depending).toEqual([]);
  });
});
