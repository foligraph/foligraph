/**
 * The Studio helper's HTTP server (node:http): the Studio's static build at
 * "/" and the API of api.ts at "/api", on loopback only. Every /api request
 * needs the session token; Host headers other than localhost / 127.0.0.1 /
 * [::1] are refused (DNS rebinding).
 */
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { promises as fsp, realpathSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import type { ApiError, FsSnapshot } from './api.js';
import { contentTypeOf } from './assets.js';
import { HelperError, toApiError } from './errors.js';
import { Workspace, type WorkspaceOptions } from './workspace.js';

export interface HelperOptions extends Omit<WorkspaceOptions, 'root'> {
  /** The working copy. */
  root: string;
  /** Port (default 0: any free port). */
  port?: number;
  /** Loopback address to bind (default 127.0.0.1); anything else is refused. */
  host?: string;
  /** The Studio's static build (apps/studio/out). */
  studioDir?: string;
  /** The session token (default: 32 random bytes, hex). */
  token?: string;
  /** Largest request body in bytes (default 256 MiB, for asset uploads). */
  maxBodyBytes?: number;
}

export interface HelperHandle {
  /** The Studio's URL with the token in its fragment: http://127.0.0.1:<port>/#token=<token> */
  url: string;
  token: string;
  port: number;
  host: string;
  server: Server;
  workspace: Workspace;
  close(): Promise<void>;
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', '::1', 'localhost']);

export function isLoopbackAddress(host: string): boolean {
  return LOOPBACK_HOSTS.has(host) || /^127(\.\d{1,3}){3}$/.test(host) || host === '::ffff:127.0.0.1';
}

/** Host header: localhost, 127.0.0.1 or [::1], with the helper's port if a port is given. */
export function isAllowedHost(header: string | undefined, port: number): boolean {
  if (!header) return false;
  const m = /^(localhost|127\.0\.0\.1|\[::1\])(?::(\d+))?$/i.exec(header.trim());
  if (!m) return false;
  return m[2] === undefined || Number(m[2]) === port;
}

function isAllowedOrigin(origin: string, port: number): boolean {
  const m = /^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(?::(\d+))?$/i.exec(origin);
  return !!m && Number(m[2] ?? 80) === port;
}

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json',
  '.xml': 'application/xml',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
};

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(text),
    'Cache-Control': 'no-store',
  });
  res.end(text);
}

function sendError(res: ServerResponse, status: number, error: ApiError): void {
  // A temporary refusal says when to come back (RFC 9110 10.2.3).
  if (error.retryAfter !== undefined) res.setHeader('Retry-After', String(error.retryAfter));
  sendJson(res, status, error);
}

async function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  const declared = Number(req.headers['content-length'] ?? 0);
  if (declared > limit) throw new HelperError('The request body is too large', { status: 413, code: 'too-large' });
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HelperError('The request body is too large', { status: 413, code: 'too-large' });
    chunks.push(chunk as Buffer);
  }
  return Buffer.concat(chunks);
}

async function readJson<T>(req: IncomingMessage, limit: number): Promise<T> {
  const body = await readBody(req, Math.min(limit, 16 * 1024 * 1024));
  if (!body.length) return {} as T;
  try {
    return JSON.parse(body.toString('utf8')) as T;
  } catch {
    throw new HelperError('The request body is not valid JSON', { code: 'invalid-request' });
  }
}

// ---------- working copy files (/api/fs) ----------

/**
 * Resolves a repository path for /api/fs: inside the working copy (also
 * through symbolic links) and never inside .git.
 */
async function checkFsPath(workspace: Workspace, path: string | null, allowRoot: boolean): Promise<string> {
  if (path === null) throw new HelperError('The query parameter "path" is required', { code: 'invalid-request' });
  if (path.includes('\0') || path.includes('\\')) throw new HelperError(`Invalid path "${path}"`, { status: 403, code: 'invalid-path' });
  const segs = path.split('/').filter((s) => s !== '' && s !== '.');
  if (segs.includes('..') || path.startsWith('/') || /^[a-zA-Z]:/.test(path)) {
    throw new HelperError(`Path outside the working copy: ${path}`, { status: 403, code: 'invalid-path' });
  }
  if (segs.some((s) => s.toLowerCase() === '.git')) throw new HelperError(`The .git folder is off limits: ${path}`, { status: 403, code: 'invalid-path' });
  if (!segs.length && !allowRoot) throw new HelperError('A file path is required', { code: 'invalid-request' });
  let abs: string;
  try {
    abs = workspace.fs.abs(segs.join('/'));
  } catch {
    throw new HelperError(`Path outside the working copy: ${path}`, { status: 403, code: 'invalid-path' });
  }
  // Symbolic links must not lead out of the working copy.
  const realRoot = realpathSync(workspace.root);
  let probe = abs;
  while (true) {
    try {
      const real = await fsp.realpath(probe);
      if (real !== realRoot && !real.startsWith(realRoot + sep)) {
        throw new HelperError(`Path outside the working copy: ${path}`, { status: 403, code: 'invalid-path' });
      }
      break;
    } catch (e) {
      if (e instanceof HelperError) throw e;
      const parent = dirname(probe);
      if (parent === probe) break;
      probe = parent;
    }
  }
  return segs.join('/');
}

// ---------- static Studio files ----------

async function fileAt(p: string): Promise<string | null> {
  try {
    const st = await fsp.stat(p);
    if (st.isFile()) return p;
    if (st.isDirectory()) {
      const index = join(p, 'index.html');
      if ((await fsp.stat(index).catch(() => null))?.isFile()) return index;
    }
  } catch {
    // not there
  }
  return null;
}

async function serveStatic(req: IncomingMessage, res: ServerResponse, studioDir: string | undefined, pathname: string): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendError(res, 405, { error: 'Method not allowed' });
    return;
  }
  if (!studioDir) {
    res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('The Studio build was not found. Build it with "pnpm --filter studio build" (apps/studio/out).\n');
    return;
  }
  let decoded: string;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    sendError(res, 400, { error: 'Bad path' });
    return;
  }
  if (decoded.includes('\0') || decoded.includes('\\')) {
    sendError(res, 400, { error: 'Bad path' });
    return;
  }
  const rel = normalize(decoded).replace(/^([/\\])+/, '');
  const candidate = resolve(studioDir, rel);
  if (candidate !== studioDir && !candidate.startsWith(studioDir + sep)) {
    sendError(res, 403, { error: 'Forbidden', code: 'invalid-path' });
    return;
  }
  let file = (await fileAt(candidate)) ?? (extname(candidate) ? null : await fileAt(candidate + '.html'));
  // Single-page app: unknown routes get index.html; unknown assets are 404.
  if (!file && !extname(candidate)) file = await fileAt(join(studioDir, 'index.html'));
  if (file) {
    const real = await fsp.realpath(file).catch(() => null);
    if (!real || (real !== studioDir && !real.startsWith(studioDir + sep))) file = null;
  }
  if (!file) {
    res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found\n');
    return;
  }
  const data = await fsp.readFile(file);
  const immutable = rel.startsWith('_next/static/');
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': data.length,
    'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
  });
  res.end(req.method === 'HEAD' ? undefined : data);
}

// ---------- API ----------

type Handler = (ctx: { req: IncomingMessage; res: ServerResponse; url: URL; params: string[] }) => Promise<unknown>;

export interface Route {
  method: string;
  pattern: RegExp;
  handler: Handler;
  /** The handler writes the response itself. */
  raw?: boolean;
}

/** The API table (exported for the test that checks the Cache-Control of every GET route). */
export function routes(workspace: Workspace, maxBody: number): Route[] {
  const q = (url: URL, name: string) => url.searchParams.get(name);
  const ok = { ok: true } as const;
  const name = (params: string[]) => decodeURIComponent(params[0]!);
  return [
    { method: 'GET', pattern: /^\/api\/session$/, handler: () => workspace.session() },

    // files of the working copy
    {
      method: 'GET',
      pattern: /^\/api\/fs\/list$/,
      handler: async ({ url }) => workspace.fs.list(await checkFsPath(workspace, q(url, 'path') ?? '', true)),
    },
    {
      method: 'GET',
      pattern: /^\/api\/fs\/read$/,
      raw: true,
      handler: async ({ url, res }) => {
        const text = await workspace.fs.readText(await checkFsPath(workspace, q(url, 'path'), false));
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': 'text/plain; charset=utf-8',
          'Content-Length': Buffer.byteLength(text),
          'Cache-Control': 'no-store',
        });
        res.end(text);
        return undefined;
      },
    },
    {
      // A whole folder tree in one response: every folder's listing and every .json/.md
      // file's text. The Studio reads a working copy of 10,000 entries with it in one request.
      method: 'GET',
      pattern: /^\/api\/fs\/snapshot$/,
      handler: async ({ url }) => {
        const root = await checkFsPath(workspace, q(url, 'path') ?? '', true);
        const snapshot: FsSnapshot = { dirs: {}, files: {} };
        let level = [root];
        while (level.length) {
          const next: string[] = [];
          for (const dir of level) {
            let items;
            try {
              items = await workspace.fs.list(dir);
            } catch {
              continue; // a missing folder is simply not in the snapshot
            }
            snapshot.dirs[dir] = items;
            await Promise.all(
              items.map(async (it) => {
                const p = dir ? `${dir}/${it.name}` : it.name;
                if (it.kind === 'directory') {
                  if (p !== '.git') next.push(p);
                } else if (/\.(json|md)$/i.test(it.name)) {
                  snapshot.files[p] = await workspace.fs.readText(p);
                }
              }),
            );
          }
          level = next;
        }
        return snapshot;
      },
    },
    {
      method: 'GET',
      pattern: /^\/api\/fs\/exists$/,
      handler: async ({ url }) => ({ exists: await workspace.fs.exists(await checkFsPath(workspace, q(url, 'path') ?? '', true)) }),
    },
    {
      method: 'PUT',
      pattern: /^\/api\/fs\/write$/,
      handler: async ({ url, req }) => {
        const path = await checkFsPath(workspace, q(url, 'path'), false);
        const body = await readBody(req, maxBody);
        await workspace.fs.writeText(path, body.toString('utf8'));
        return ok;
      },
    },
    {
      method: 'POST',
      pattern: /^\/api\/fs\/mkdir$/,
      handler: async ({ url }) => {
        await workspace.fs.mkdir(await checkFsPath(workspace, q(url, 'path'), false));
        return ok;
      },
    },
    {
      method: 'DELETE',
      pattern: /^\/api\/fs\/remove$/,
      handler: async ({ url }) => {
        await workspace.fs.remove(await checkFsPath(workspace, q(url, 'path'), false));
        return ok;
      },
    },

    // changes
    { method: 'GET', pattern: /^\/api\/changes$/, handler: () => workspace.listChanges() },
    {
      method: 'POST',
      pattern: /^\/api\/changes$/,
      handler: async ({ req }) => {
        const body = await readJson<{ name?: unknown }>(req, maxBody);
        if (typeof body.name !== 'string') throw new HelperError('A change name is required', { code: 'invalid-request' });
        return workspace.startChange(body.name);
      },
    },
    {
      method: 'POST',
      pattern: /^\/api\/changes\/checkout$/,
      handler: async ({ req }) => {
        const body = await readJson<{ branch?: unknown }>(req, maxBody);
        if (typeof body.branch !== 'string') throw new HelperError('A branch is required', { code: 'invalid-request' });
        return workspace.checkout(body.branch);
      },
    },
    { method: 'POST', pattern: /^\/api\/commit$/, handler: async ({ req }) => workspace.commit(await readJson(req, maxBody)) },
    {
      method: 'POST',
      pattern: /^\/api\/changes\/([^/]+)\/submit$/,
      handler: async ({ req, params }) => workspace.submit(name(params), await readJson(req, maxBody)),
    },
    { method: 'GET', pattern: /^\/api\/changes\/([^/]+)\/review$/, handler: ({ params }) => workspace.review(name(params)) },
    { method: 'POST', pattern: /^\/api\/changes\/([^/]+)\/merge$/, handler: ({ params }) => workspace.merge(name(params)) },
    { method: 'POST', pattern: /^\/api\/changes\/([^/]+)\/discard$/, handler: ({ params }) => workspace.discard(name(params)) },
    { method: 'POST', pattern: /^\/api\/changes\/([^/]+)\/reopen$/, handler: ({ params }) => workspace.reopen(name(params)) },
    { method: 'POST', pattern: /^\/api\/changes\/([^/]+)\/update$/, handler: ({ params }) => workspace.update(name(params)) },
    {
      method: 'GET',
      pattern: /^\/api\/changes\/([^/]+)\/files$/,
      handler: ({ params, url }) => {
        const at = q(url, 'at');
        if (at !== 'base' && at !== 'head') throw new HelperError('Say which version: at=base or at=head', { code: 'invalid-request' });
        return workspace.changeFiles(name(params), at);
      },
    },
    { method: 'GET', pattern: /^\/api\/changes\/([^/]+)\/conflicts$/, handler: ({ params }) => workspace.conflicts(name(params)) },
    {
      method: 'POST',
      pattern: /^\/api\/changes\/([^/]+)\/resolve$/,
      handler: async ({ req, params }) => workspace.resolve(name(params), await readJson(req, maxBody)),
    },

    // assets
    {
      method: 'GET',
      pattern: /^\/api\/assets\/([^/]+)$/,
      raw: true,
      handler: async ({ res, params }) => {
        const key = name(params);
        const bytes = await workspace.readAsset(key);
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': contentTypeOf(key),
          'Content-Length': bytes.length,
          // A drawing may hold a script: it never runs, even when the file is opened by itself.
          'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
          'Cache-Control': 'private, max-age=31536000, immutable',
        });
        res.end(bytes);
        return undefined;
      },
    },
    {
      method: 'POST',
      pattern: /^\/api\/assets$/,
      handler: async ({ req, url }) => {
        const fileName = q(url, 'name');
        if (!fileName) throw new HelperError('The query parameter "name" is required', { code: 'invalid-request' });
        const bytes = await readBody(req, maxBody);
        const type = req.headers['content-type']?.split(';')[0]?.trim();
        return workspace.uploadAsset(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.length), fileName, type);
      },
    },
  ];
}

function tokenMatches(given: string | string[] | undefined, token: string): boolean {
  if (typeof given !== 'string') return false;
  const a = Buffer.from(given);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Starts the Studio helper on loopback. */
export async function startHelper(options: HelperOptions): Promise<HelperHandle> {
  const requested = options.host ?? '127.0.0.1';
  if (!isLoopbackAddress(requested)) {
    throw new HelperError(`The Studio helper listens on loopback only, not on "${requested}"`, { status: 500, code: 'not-loopback' });
  }
  const host = requested === 'localhost' ? '127.0.0.1' : requested;
  const token = options.token ?? randomBytes(32).toString('hex');
  if (token.length < 16) throw new HelperError('The session token is too short', { status: 500, code: 'weak-token' });
  const maxBody = options.maxBodyBytes ?? 256 * 1024 * 1024;
  const { port: _port, host: _host, studioDir: _studioDir, token: _token, maxBodyBytes: _max, ...wsOptions } = options;
  const workspace = await Workspace.open(wsOptions);
  let studioDir: string | undefined;
  if (options.studioDir) {
    try {
      studioDir = realpathSync(resolve(options.studioDir));
    } catch {
      studioDir = undefined; // served as "build not found"
    }
  }
  const table = routes(workspace, maxBody);
  let port = 0;

  const server = createServer((req, res) => {
    void (async () => {
      try {
        if (!isAllowedHost(req.headers.host, port)) {
          sendError(res, 403, { error: 'Forbidden host', code: 'forbidden-host' });
          return;
        }
        const url = new URL(req.url ?? '/', `http://127.0.0.1:${port}`);
        if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
          const origin = req.headers.origin;
          if (origin !== undefined && !isAllowedOrigin(origin, port)) {
            sendError(res, 403, { error: 'Forbidden origin', code: 'forbidden-origin' });
            return;
          }
          if (!tokenMatches(req.headers['x-foligraph-token'], token)) {
            sendError(res, 401, { error: 'Missing or wrong session token', code: 'unauthorized' });
            return;
          }
          const candidates = table.filter((r) => r.pattern.test(url.pathname));
          if (!candidates.length) {
            sendError(res, 404, { error: `No such API: ${url.pathname}`, code: 'not-found' });
            return;
          }
          const route = candidates.find((r) => r.method === req.method);
          if (!route) {
            sendError(res, 405, { error: `${req.method} is not allowed on ${url.pathname}`, code: 'method-not-allowed' });
            return;
          }
          const params = route.pattern.exec(url.pathname)!.slice(1);
          const result = await route.handler({ req, res, url, params });
          if (!route.raw) sendJson(res, 200, result === undefined ? null : result);
          return;
        }
        await serveStatic(req, res, studioDir, url.pathname);
      } catch (e) {
        const { status, body } = toApiError(e);
        if (!res.headersSent) sendError(res, status, body);
        else res.end();
      }
    })();
  });

  await new Promise<void>((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, host, () => {
      server.off('error', reject);
      resolveListen();
    });
  });
  const address = server.address() as AddressInfo;
  if (!isLoopbackAddress(address.address)) {
    server.close();
    throw new HelperError(`The Studio helper bound a non-loopback address (${address.address})`, { status: 500, code: 'not-loopback' });
  }
  port = address.port;
  const urlHost = address.family === 'IPv6' ? `[${address.address}]` : address.address;
  return {
    url: `http://${urlHost}:${port}/#token=${token}`,
    token,
    port,
    host: address.address,
    server,
    workspace,
    close: () =>
      new Promise<void>((resolveClose) => {
        server.close(() => resolveClose());
        server.closeAllConnections?.();
      }),
  };
}
