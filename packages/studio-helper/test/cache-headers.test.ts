/**
 * ADR "Immutable objects, one pointer revalidated": every answer of the Studio helper says how it may
 * be kept. The working copy changes under the Studio at any moment, so the API is never stored by a
 * cache (no-store); an asset is named by the hash of its content (private, immutable); the Studio's
 * hashed build files are immutable and its pages are revalidated (no-cache).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startHelper, type HelperHandle } from '../src/index.js';
import { routes } from '../src/server.js';
import { copyFixture } from './helpers.js';

function get(port: number, path: string, headers: Record<string, string> = {}): Promise<{ status: number; cacheControl: string | undefined }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: '127.0.0.1', port, path, headers: { host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      res.resume();
      res.on('end', () => resolve({ status: res.statusCode ?? 0, cacheControl: res.headers['cache-control'] }));
    });
    req.on('error', reject);
    req.end();
  });
}

/** One example request for each GET route of the API table. A new GET route needs one here. */
const EXAMPLES: Record<string, string> = {
  '^\\/api\\/session$': '/api/session',
  '^\\/api\\/fs\\/list$': '/api/fs/list?path=content',
  '^\\/api\\/fs\\/read$': '/api/fs/read?path=content/home/meta.json',
  '^\\/api\\/fs\\/snapshot$': '/api/fs/snapshot?path=model',
  '^\\/api\\/fs\\/exists$': '/api/fs/exists?path=content/home/meta.json',
  '^\\/api\\/changes$': '/api/changes',
  '^\\/api\\/changes\\/([^/]+)\\/review$': '/api/changes/spring/review',
  '^\\/api\\/changes\\/([^/]+)\\/files$': '/api/changes/spring/files?side=head',
  '^\\/api\\/changes\\/([^/]+)\\/conflicts$': '/api/changes/spring/conflicts',
  '^\\/api\\/assets\\/([^/]+)$': '/api/assets/{key}',
};

describe('Cache-Control of the Studio helper', () => {
  let fixture: { dir: string; cleanup: () => void };
  let helper: HelperHandle;

  beforeEach(async () => {
    fixture = copyFixture();
    const studioDir = join(fixture.dir, '..', `${fixture.dir.split('/').pop()}-studio`);
    mkdirSync(join(studioDir, '_next/static'), { recursive: true });
    writeFileSync(join(studioDir, 'index.html'), '<!doctype html><title>Studio</title>');
    writeFileSync(join(studioDir, '_next/static/app.js'), 'console.log(1)');
    writeFileSync(join(fixture.dir, 'foligraph.config.json'), JSON.stringify({ assets: { store: 'assets' } }));
    helper = await startHelper({ root: fixture.dir, studioDir, hosting: null });
  });

  afterEach(async () => {
    await helper.close();
    fixture.cleanup();
  });

  it('every GET route of the API says no-store, but an asset named by its content, which is private and immutable', async () => {
    const auth = { 'x-foligraph-token': helper.token };
    const up = await new Promise<string>((resolve, reject) => {
      const req = request(
        { host: '127.0.0.1', port: helper.port, path: '/api/assets?name=logo.svg', method: 'POST', headers: { host: `127.0.0.1:${helper.port}`, ...auth } },
        (res) => {
          let body = '';
          res.on('data', (c: Buffer) => (body += c.toString('utf8')));
          res.on('end', () => resolve((JSON.parse(body) as { key: string }).key));
        },
      );
      req.on('error', reject);
      req.end('<svg xmlns="http://www.w3.org/2000/svg"/>');
    });
    const gets = routes(helper.workspace, 1024).filter((r) => r.method === 'GET');
    expect(gets.map((r) => r.pattern.source).filter((p) => !(p in EXAMPLES))).toEqual([]);
    for (const route of gets) {
      const path = EXAMPLES[route.pattern.source]!.replace('{key}', up);
      const r = await get(helper.port, path, auth);
      expect(r.cacheControl, `${path} (${r.status})`).toBe(route.pattern.source.startsWith('^\\/api\\/assets') ? 'private, max-age=31536000, immutable' : 'no-store');
    }
    // Refusals too: a cache never keeps an error for the next request.
    expect((await get(helper.port, '/api/session')).cacheControl).toBe('no-store');
  });

  it("the Studio's hashed build files are immutable and its pages revalidated", async () => {
    expect((await get(helper.port, '/_next/static/app.js')).cacheControl).toBe('public, max-age=31536000, immutable');
    expect((await get(helper.port, '/')).cacheControl).toBe('no-cache');
    expect((await get(helper.port, '/changes/spring')).cacheControl).toBe('no-cache');
  });
});
