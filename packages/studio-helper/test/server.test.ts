import { mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { request } from 'node:http';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isAllowedHost, startHelper, type HelperHandle, type S3Like } from '../src/index.js';
import { copyFixture } from './helpers.js';

interface Reply {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  text: string;
  json: () => any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

function call(port: number, path: string, options: { method?: string; headers?: Record<string, string>; body?: string | Buffer } = {}): Promise<Reply> {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: '127.0.0.1', port, path, method: options.method ?? 'GET', headers: { host: `127.0.0.1:${port}`, ...options.headers } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => {
          const text = Buffer.concat(chunks).toString('utf8');
          resolve({ status: res.statusCode ?? 0, headers: res.headers, text, json: () => JSON.parse(text) });
        });
      },
    );
    req.on('error', reject);
    req.end(options.body);
  });
}

describe('Studio helper server', () => {
  let fixture: { dir: string; cleanup: () => void };
  let helper: HelperHandle;
  let s3: { commands: { name: string; input: any }[] }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const studio = () => join(fixture.dir, '..', `${fixture.dir.split('/').pop()}-studio`);

  beforeEach(async () => {
    fixture = copyFixture();
    const studioDir = studio();
    mkdirSync(join(studioDir, '_next/static'), { recursive: true });
    writeFileSync(join(studioDir, 'index.html'), '<!doctype html><title>Studio</title>');
    writeFileSync(join(studioDir, 'entries.html'), '<!doctype html><title>Entries</title>');
    writeFileSync(join(studioDir, '_next/static/app.js'), 'console.log(1)');
    s3 = { commands: [] };
    const client: S3Like = {
      send: async (cmd) => {
        const c = cmd as { constructor: { name: string }; input: unknown };
        s3.commands.push({ name: c.constructor.name, input: c.input });
        if (c.constructor.name === 'HeadObjectCommand') throw Object.assign(new Error('NotFound'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } });
        return {};
      },
    };
    helper = await startHelper({ root: fixture.dir, studioDir, hosting: null, s3Client: client });
  });

  afterEach(async () => {
    await helper.close();
    fixture.cleanup();
  });

  const auth = () => ({ 'x-foligraph-token': helper.token });

  it('binds loopback only and puts the token in the URL fragment', async () => {
    expect(helper.host).toBe('127.0.0.1');
    expect(helper.url).toBe(`http://127.0.0.1:${helper.port}/#token=${helper.token}`);
    expect(helper.token).toMatch(/^[0-9a-f]{64}$/);
    await expect(startHelper({ root: fixture.dir, host: '0.0.0.0' })).rejects.toMatchObject({ code: 'not-loopback' });
    await expect(startHelper({ root: fixture.dir, host: '192.168.1.10' })).rejects.toMatchObject({ code: 'not-loopback' });
  });

  it('refuses API requests without the right token', async () => {
    expect((await call(helper.port, '/api/session')).status).toBe(401);
    expect((await call(helper.port, '/api/session', { headers: { 'x-foligraph-token': 'wrong' } })).json()).toMatchObject({ code: 'unauthorized' });
    const ok = await call(helper.port, '/api/session', { headers: auth() });
    expect(ok.status).toBe(200);
    expect(ok.json()).toMatchObject({ branch: '', mainBranch: 'main', branchPrefix: 'change/', hosting: null, hostingToken: false, assets: true });
  });

  it('refuses a foreign Host header and a foreign Origin', async () => {
    const r = await call(helper.port, '/api/session', { headers: { ...auth(), host: `evil.example:${helper.port}` } });
    expect(r.status).toBe(403);
    expect(r.json()).toMatchObject({ code: 'forbidden-host' });
    expect((await call(helper.port, '/', { headers: { host: 'attacker.test' } })).status).toBe(403);
    expect((await call(helper.port, '/api/session', { headers: { ...auth(), host: `localhost:${helper.port}` } })).status).toBe(200);
    expect((await call(helper.port, '/api/session', { headers: { ...auth(), host: `localhost:1` } })).status).toBe(403);
    expect((await call(helper.port, '/api/session', { headers: { ...auth(), origin: 'https://evil.example' } })).status).toBe(403);
    expect((await call(helper.port, '/api/session', { headers: { ...auth(), origin: `http://127.0.0.1:${helper.port}` } })).status).toBe(200);
    expect(isAllowedHost('[::1]:8080', 8080)).toBe(true);
    expect(isAllowedHost('127.0.0.1.nip.io:8080', 8080)).toBe(false);
  });

  it('reads, writes, lists and removes files of the working copy', async () => {
    const read = await call(helper.port, '/api/fs/read?path=content/home/meta.json', { headers: auth() });
    expect(read.status).toBe(200);
    expect(read.headers['content-type']).toBe('text/plain; charset=utf-8');
    expect(JSON.parse(read.text)).toMatchObject({ type: 'Page', fields: { title: 'Acme' } });

    const list = await call(helper.port, '/api/fs/list?path=content/home', { headers: auth() });
    expect(list.json()).toContainEqual({ name: 'meta.json', kind: 'file' });
    expect(list.json()).toContainEqual({ name: 'blog', kind: 'directory' });

    expect((await call(helper.port, '/api/fs/mkdir?path=content/home/news', { method: 'POST', headers: auth() })).json()).toEqual({ ok: true });
    const w = await call(helper.port, '/api/fs/write?path=content/home/news/index.md', { method: 'PUT', headers: auth(), body: '# News\n' });
    expect(w.json()).toEqual({ ok: true });
    expect((await call(helper.port, '/api/fs/exists?path=content/home/news/index.md', { headers: auth() })).json()).toEqual({ exists: true });
    expect((await call(helper.port, '/api/fs/remove?path=content/home/news', { method: 'DELETE', headers: auth() })).json()).toEqual({ ok: true });
    expect((await call(helper.port, '/api/fs/exists?path=content/home/news', { headers: auth() })).json()).toEqual({ exists: false });

    const missing = await call(helper.port, '/api/fs/read?path=content/nope/meta.json', { headers: auth() });
    expect(missing.status).toBe(404);
    expect(missing.json()).toMatchObject({ code: 'not-found' });
  });

  it('reads a whole folder tree in one snapshot request', async () => {
    const r = await call(helper.port, '/api/fs/snapshot?path=content', { headers: auth() });
    expect(r.status).toBe(200);
    const snap = r.json() as { dirs: Record<string, { name: string }[]>; files: Record<string, string> };
    expect(snap.dirs['content/home']).toContainEqual({ name: 'blog', kind: 'directory' });
    expect(JSON.parse(snap.files['content/home/blog/post-1/meta.json']!)).toMatchObject({ type: 'Article' });
    expect(Object.keys(snap.files).every((f) => /\.(json|md)$/.test(f))).toBe(true);
    const out = await call(helper.port, `/api/fs/snapshot?path=${encodeURIComponent('../..')}`, { headers: auth() });
    expect(out.status).toBe(403);
  });

  it('refuses paths outside the working copy, into .git or through a symbolic link', async () => {
    for (const p of ['../package.json', 'content/../../x', '/etc/passwd', '.git/config', 'content/.GIT/config']) {
      const r = await call(helper.port, `/api/fs/read?path=${encodeURIComponent(p)}`, { headers: auth() });
      expect(r.status, p).toBe(403);
      expect(r.json().code).toBe('invalid-path');
    }
    const w = await call(helper.port, `/api/fs/write?path=${encodeURIComponent('.git/hooks/pre-commit')}`, { method: 'PUT', headers: auth(), body: 'x' });
    expect(w.status).toBe(403);
    symlinkSync('/etc', join(fixture.dir, 'escape'));
    const l = await call(helper.port, `/api/fs/read?path=${encodeURIComponent('escape/hosts')}`, { headers: auth() });
    expect(l.status).toBe(403);
  });

  it('serves the Studio with MIME types, .html routes, SPA fallback and no traversal', async () => {
    const root = await call(helper.port, '/');
    expect(root.status).toBe(200);
    expect(root.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(root.text).toContain('<title>Studio</title>');
    expect((await call(helper.port, '/entries')).text).toContain('<title>Entries</title>');
    expect((await call(helper.port, '/changes/spring-campaign')).text).toContain('<title>Studio</title>');
    const js = await call(helper.port, '/_next/static/app.js');
    expect(js.headers['content-type']).toBe('text/javascript; charset=utf-8');
    expect(js.headers['cache-control']).toContain('immutable');
    expect((await call(helper.port, '/missing.js')).status).toBe(404);
    for (const p of ['/../../../etc/passwd', '/%2e%2e/%2e%2e/%2e%2e/etc/passwd', '/..%2f..%2f..%2fetc%2fpasswd']) {
      const r = await call(helper.port, p);
      expect(r.text, p).not.toContain('root:');
    }
    expect((await call(helper.port, '/api/nope', { headers: auth() })).status).toBe(404);
    expect((await call(helper.port, '/api/session', { method: 'DELETE', headers: auth() })).status).toBe(405);
  });

  it('uploads an asset under its content-hash key', async () => {
    const r = await call(helper.port, '/api/assets?name=Hero.JPG', { method: 'POST', headers: { ...auth(), 'content-type': 'image/jpeg' }, body: Buffer.from([1, 2, 3]) });
    expect(r.status).toBe(200);
    expect(r.json()).toEqual({
      key: '039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81.jpg',
      size: 3,
      contentType: 'image/jpeg',
      existed: false,
    });
    expect(s3.commands.map((c) => c.name)).toEqual(['HeadObjectCommand', 'PutObjectCommand']);
    expect(s3.commands[1]!.input).toMatchObject({
      Bucket: 'acme-assets',
      Key: 'assets/039058c6f2c0cb492c533b0a4d14ef77cc0f78abccced5287d84a1a2011cfb81.jpg',
      ContentType: 'image/jpeg',
    });
  });

  it('serves a stored picture by its key only, with the token, and never lets a script in it run', async () => {
    const config = join(fixture.dir, 'foligraph.config.json');
    const was = JSON.parse(readFileSync(config, 'utf8'));
    writeFileSync(config, JSON.stringify({ ...was, assets: { store: 'assets' } }));
    const drawing = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>';
    const up = await call(helper.port, '/api/assets?name=logo.svg', { method: 'POST', headers: auth(), body: drawing });
    const { key } = up.json();
    expect((await call(helper.port, `/api/assets/${key}`)).status).toBe(401);
    const r = await call(helper.port, `/api/assets/${key}`, { headers: auth() });
    expect(r.status).toBe(200);
    expect(r.text).toBe(drawing);
    expect(r.headers['content-type']).toBe('image/svg+xml');
    expect(r.headers['x-content-type-options']).toBe('nosniff');
    expect(r.headers['content-security-policy']).toContain('sandbox');
    expect((await call(helper.port, `/api/assets/${'0'.repeat(64)}.svg`, { headers: auth() })).status).toBe(404);
    for (const bad of ['foligraph.config.json', '..%2Ffoligraph.config.json', '%2Fetc%2Fpasswd']) expect((await call(helper.port, `/api/assets/${bad}`, { headers: auth() })).status, bad).toBe(400);
  });
});
