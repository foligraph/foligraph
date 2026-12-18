import { beforeAll, describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
// The tests build a Publication with the core (a devDependency, through its published entry points); the SDK itself does not depend on it.
import { planPublication, readRepository, POINTER_FILE, PUBLICATION_FORMAT } from '@foligraph/core';
import { NodeFileSystem } from '@foligraph/core/node';
import { createClient, FORMATS, NotFoundError, trimSlashes, UnsupportedFormatError, type ViewNode } from '../src/index.js';

const FIXTURE = fileURLToPath(new URL('../../../fixtures/acme-content', import.meta.url));

/** A fixture static server: a map of files under "main/", counting requests. */
function staticServer(files: Map<string, string>) {
  const log: string[] = [];
  const failures = new Map<string, number[]>(); // url suffix -> statuses to answer first
  const fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    log.push(url);
    const key = url.replace('https://views.test/', '');
    const queued = [...failures.entries()].find(([k]) => key.endsWith(k));
    if (queued && queued[1].length) return new Response('busy', { status: queued[1].shift()! });
    const body = files.get(key);
    return body === undefined ? new Response('not found', { status: 404 }) : new Response(body, { status: 200 });
  }) as typeof globalThis.fetch;
  return { fetch, log, failures, files };
}

let files: Map<string, string>;

beforeAll(async () => {
  const repo = await readRepository(new NodeFileSystem(FIXTURE));
  const plan = await planPublication(repo, { branch: 'main', commit: 'a1b2c3d' });
  files = new Map([[`main/${POINTER_FILE}`, JSON.stringify(plan.pointer)]]);
  for (const [k, v] of plan.objects) files.set(`main/${k}`, v);
});

describe('SDK', () => {
  it('reads from the base URL and prefix with their slashes trimmed, in linear time on many slashes', async () => {
    const server = staticServer(files);
    const client = createClient({ baseUrl: 'https://views.test///', prefix: '/main/', fetch: server.fetch });
    await client.publication();
    expect(server.log[0]).toMatch(/^https:\/\/views\.test\/main\/[^/]/);
    expect(trimSlashes('//a/b//')).toBe('a/b');
    expect(trimSlashes('//a/b//', false)).toBe('//a/b');
    const text = `${'/'.repeat(200_000)}x`;
    const started = performance.now();
    expect(trimSlashes(text)).toBe('x');
    expect(performance.now() - started).toBeLessThan(100);
  });

  it('reads a variant in 1 request once the pointer is known', async () => {
    const server = staticServer(files);
    const client = createClient({ baseUrl: 'https://views.test', fetch: server.fetch });
    await client.publication(); // the pointer, shared by every read
    server.log.length = 0;
    const list = (await client.view('blog', 'list')) as ViewNode[];
    expect(server.log).toHaveLength(1);
    expect(list.map((n) => n.fields.title)).toEqual(['Spring sale', 'New rockets']);
  });

  it('reads the whole tree of a view, with the entries its relations point at embedded', async () => {
    const client = createClient({ baseUrl: 'https://views.test', fetch: staticServer(files).fetch });
    const home = (await client.view('home')) as ViewNode;
    const post1 = home.children!.find((c) => c.path === 'home/blog')!.children![0]!;
    expect(post1.relations?.author).toMatchObject({ path: 'home/authors/jane', fields: { name: 'Jane Doe' }, edge: { role: 'author' } });
  });

  it('fetches the manifest and only the chosen fragments: 1 + N requests', async () => {
    const server = staticServer(files);
    const client = createClient({ baseUrl: 'https://views.test', fetch: server.fetch });
    await client.publication();
    server.log.length = 0;
    const home = (await client.select('home', { subtrees: ['home/about', 'home/blog'] })) as ViewNode;
    expect(server.log).toHaveLength(3);
    expect(home.path).toBe('home');
    expect(home.children!.map((c) => c.path)).toEqual(['home/about', 'home/blog']);
  });

  it('assembles field groups onto the structure', async () => {
    const client = createClient({ baseUrl: 'https://views.test', fetch: staticServer(files).fetch });
    const teasers = (await client.select('blog', { groups: ['teaser'] })) as ViewNode[];
    expect(teasers[0]).toEqual({ path: 'home/blog/post-1', type: 'Article', fields: { title: 'Spring sale', summary: 'Everything 20% off.' } });
  });

  it('returns a typed not-found error for a missing view and no partial tree', async () => {
    const client = createClient({ baseUrl: 'https://views.test', fetch: staticServer(files).fetch });
    await expect(client.view('pricing')).rejects.toMatchObject({ name: 'NotFoundError', kind: 'view', target: 'pricing' });
  });

  it('returns a typed not-found error naming a fragment the server lost', async () => {
    const pointer = JSON.parse(files.get(`main/${POINTER_FILE}`)!);
    const manifest = JSON.parse(files.get(`main/${pointer.views.home.manifest}`)!);
    const lost = manifest.fragments.find((f: { at: string }) => f.at === 'home/blog').object;
    const broken = new Map(files);
    broken.delete(`main/${lost}`);
    const client = createClient({ baseUrl: 'https://views.test', fetch: staticServer(broken).fetch });
    const err = await client.select('home', { subtrees: ['home/blog'] }).catch((e) => e);
    expect(err).toBeInstanceOf(NotFoundError);
    expect(err).toMatchObject({ kind: 'fragment', target: 'home/blog' });
  });

  it('retries a 503 and answers a second read from its cache', async () => {
    const server = staticServer(files);
    const pointer = JSON.parse(files.get(`main/${POINTER_FILE}`)!);
    server.failures.set(pointer.views.home.variants.full, [503]);
    const client = createClient({ baseUrl: 'https://views.test', fetch: server.fetch, retryDelay: 1 });
    const first = await client.view('home');
    const requests = server.log.length;
    const second = await client.view('home');
    expect(second).toEqual(first);
    expect(server.log.length).toBe(requests);
  });

  it('reads a preview prefix instead of main', async () => {
    const preview = new Map([...files].map(([k, v]) => [k.replace(/^main\//, 'preview/spring-campaign/'), v]));
    const client = createClient({ baseUrl: 'https://views.test', prefix: 'preview/spring-campaign', fetch: staticServer(preview).fetch });
    expect((await client.publication()).commit).toBe('a1b2c3d');
  });
});

describe('the format of a Publication', () => {
  const withPointer = (change: (p: Record<string, unknown>) => Record<string, unknown>) => {
    const out = new Map(files);
    out.set(`main/${POINTER_FILE}`, JSON.stringify(change(JSON.parse(files.get(`main/${POINTER_FILE}`)!))));
    return out;
  };

  it('reads the format the core writes, and a pointer written before the format was named as format 1', async () => {
    expect(JSON.parse(files.get(`main/${POINTER_FILE}`)!).format).toBe(PUBLICATION_FORMAT);
    const client = createClient({ baseUrl: 'https://views.test', fetch: staticServer(files).fetch });
    expect(((await client.view('blog', 'list')) as ViewNode[]).length).toBe(2);
    const old = createClient({ baseUrl: 'https://views.test', fetch: staticServer(withPointer(({ format: _f, ...p }) => p)).fetch });
    expect(((await old.view('blog', 'list')) as ViewNode[]).length).toBe(2);
  });

  it('refuses a newer format with a typed error naming it, rather than misreading it', async () => {
    const client = createClient({ baseUrl: 'https://views.test', fetch: staticServer(withPointer((p) => ({ ...p, format: PUBLICATION_FORMAT + 1 }))).fetch });
    const err = await client.view('home').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UnsupportedFormatError);
    expect(err).toMatchObject({ name: 'UnsupportedFormatError', format: PUBLICATION_FORMAT + 1 });
    expect((err as Error).message).toMatch(/upgrade @foligraph\/sdk/);
  });

  it('reads at most two formats, among them the one the core writes', () => {
    expect(FORMATS.length).toBeLessThanOrEqual(2);
    expect(FORMATS).toContain(PUBLICATION_FORMAT);
  });
});

describe('what the SDK keeps', () => {
  it('sees a new Publication once the pointer has aged pointerTtl, never a mix of the two, and asks again for no object it has', async () => {
    const repo = await readRepository(new NodeFileSystem(FIXTURE));
    const server = staticServer(new Map(files));
    const client = createClient({ baseUrl: 'https://views.test', fetch: server.fetch, pointerTtl: 50 });
    const before = (await client.view('blog', 'list')) as ViewNode[];
    expect(before.map((n) => n.fields.title)).toEqual(['Spring sale', 'New rockets']);

    // A new Publication is switched in: its objects first, then the pointer.
    const post = repo.graph.get('home/blog/post-1')!;
    repo.graph.set('home/blog/post-1', { ...post, fields: { ...post.fields, title: 'Summer sale' } });
    const next = await planPublication(repo, { branch: 'main', commit: 'b2c3d4e' });
    for (const [k, v] of next.objects) server.files.set(`main/${k}`, v);
    server.files.set(`main/${POINTER_FILE}`, JSON.stringify(next.pointer));

    expect(((await client.view('blog', 'list')) as ViewNode[]).map((n) => n.fields.title)).toEqual(['Spring sale', 'New rockets']);
    await new Promise((r) => setTimeout(r, 60));
    expect(((await client.view('blog', 'list')) as ViewNode[]).map((n) => n.fields.title)).toEqual(['Summer sale', 'New rockets']);
    expect((await client.publication()).commit).toBe('b2c3d4e');

    // Objects are named by their content: one the client has is not fetched again.
    server.log.length = 0;
    await client.view('home');
    await client.view('home');
    expect(server.log.filter((u) => u.includes('/objects/')).length).toBe(1);
  });

  it('forgets the pointer on refresh(), so the next read sees a new Publication at once', async () => {
    const server = staticServer(new Map(files));
    const client = createClient({ baseUrl: 'https://views.test', fetch: server.fetch });
    expect((await client.publication()).commit).toBe('a1b2c3d');
    server.files.set(`main/${POINTER_FILE}`, JSON.stringify({ ...JSON.parse(files.get(`main/${POINTER_FILE}`)!), commit: 'f00d', publication: 'f00d' }));
    expect((await client.publication()).commit).toBe('a1b2c3d');
    client.refresh();
    expect((await client.publication()).commit).toBe('f00d');
  });
});

describe('requests to the static server', () => {
  it('gives a request that does not answer up after its timeout and retries it', async () => {
    const server = staticServer(files);
    let hung = 0;
    const fetch = ((input: string, init?: RequestInit) => {
      if (String(input).endsWith(POINTER_FILE) && hung++ === 0) {
        return new Promise((_r, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
      }
      return server.fetch(input, init);
    }) as typeof globalThis.fetch;
    const client = createClient({ baseUrl: 'https://views.test', fetch, timeout: 50, retryDelay: 1 });
    const started = Date.now();
    expect((await client.publication()).commit).toBe('a1b2c3d');
    expect(hung).toBe(2);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('waits as long as Retry-After asks before retrying a 429, and stops at 3 retries of a 503', async () => {
    const server = staticServer(files);
    let first = true;
    const fetch = (async (input: string, init?: RequestInit) => {
      if (first) {
        first = false;
        return new Response('slow down', { status: 429, headers: { 'retry-after': '1' } });
      }
      return server.fetch(input, init);
    }) as typeof globalThis.fetch;
    const started = Date.now();
    const client = createClient({ baseUrl: 'https://views.test', fetch, retryDelay: 1 });
    expect((await client.publication()).commit).toBe('a1b2c3d');
    expect(Date.now() - started).toBeGreaterThanOrEqual(1000);

    const down = staticServer(files);
    down.failures.set(POINTER_FILE, [503, 503, 503, 503, 503]);
    const refused = createClient({ baseUrl: 'https://views.test', fetch: down.fetch, retryDelay: 1 });
    await expect(refused.publication()).rejects.toMatchObject({ name: 'RequestError', status: 503 });
    expect(down.log).toHaveLength(4);
  });
});
