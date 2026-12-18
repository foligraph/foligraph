/**
 * @foligraph/sdk — reads published views from a static server.
 *
 * A prefix (main, or preview/<change> for a change's live preview) holds:
 *   current.json            the active Publication and its view index
 *   objects/<sha256>.json   variants, fragments and manifests (immutable)
 *
 * Reading a variant costs 1 request (the pointer is kept for pointerTtl, 30 s
 * by default, and shared by every read); a selective read costs the manifest
 * plus only the chosen fragments, fetched in parallel. Objects are named by
 * their content and never change, so they are cached for the client's lifetime:
 * the pointer is the only thing that can be out of date, and never for longer
 * than pointerTtl. Each request gives up after `timeout`; failed requests
 * (network errors, timeouts, 408, 429, 5xx) are retried with backoff and full
 * jitter, waiting what Retry-After asks. A missing view, variant or fragment is
 * a NotFoundError, never a partial tree; a Publication of a format this SDK
 * does not read is an UnsupportedFormatError.
 *
 * The SDK deliberately does not depend on @foligraph/core: it stays small.
 */

/** A target a view did not embed: a cycle, the depth limit, or a missing entry. */
export interface Ref {
  $ref: string;
  missing?: true;
  edge?: Record<string, unknown>;
}

export interface ViewNode<F = Record<string, unknown>> {
  path: string;
  type: string;
  fields: F;
  /**
   * Its relations, by relation type (or inverse) name: a followed relation
   * embeds its target (one) or targets (many, inverse), a Ref past the depth
   * limit; one the view names only among its fields gives the target paths.
   */
  relations?: Record<string, ViewNode | Ref | string | Array<ViewNode | Ref | string>>;
  /** The properties of the edge this node was embedded through. */
  edge?: Record<string, unknown>;
  body?: string;
  children?: ViewNode<F>[];
}

export type ViewDocument<F = Record<string, unknown>> = ViewNode<F> | ViewNode<F>[];

interface Pointer {
  format?: number;
  publication: string;
  branch: string;
  commit: string;
  createdAt: string;
  views: Record<string, { manifest: string; variants: Record<string, string> }>;
}

interface FragmentInfo {
  id: string;
  kind: 'subtree' | 'depth' | 'fields' | 'structure';
  at: string | number;
  object: string;
}

interface Manifest {
  view: string;
  shape: 'entry' | 'collection';
  root?: ViewNode;
  variants: Record<string, string>;
  fragments: FragmentInfo[];
}

interface StructureNode {
  path: string;
  type: string;
  children?: StructureNode[];
}

export class NotFoundError extends Error {
  readonly kind: 'view' | 'variant' | 'fragment' | 'publication';
  readonly target: string;
  constructor(kind: NotFoundError['kind'], target: string, message?: string) {
    super(message ?? `${kind} "${target}" not found`);
    this.name = 'NotFoundError';
    this.kind = kind;
    this.target = target;
  }
}

/**
 * The Publication formats this SDK reads: at most two, the one the publisher writes and the one
 * before it, so that readers can be upgraded before the publisher writes a new format.
 */
export const FORMATS: readonly number[] = [1];

/** The Publication was written in a format this SDK does not read: a newer SDK is needed. */
export class UnsupportedFormatError extends Error {
  constructor(readonly format: number) {
    super(`Publication format ${format} is not supported (this SDK reads ${FORMATS.join(', ')}): upgrade @foligraph/sdk`);
    this.name = 'UnsupportedFormatError';
  }
}

export class RequestError extends Error {
  constructor(
    readonly url: string,
    readonly status: number,
  ) {
    super(`GET ${url} failed with ${status}`);
    this.name = 'RequestError';
  }
}

export interface ClientOptions {
  /** Base URL of the static server, e.g. "https://views.example.com". */
  baseUrl: string;
  /** "main" (default) or a preview prefix such as "preview/spring-campaign". */
  prefix?: string;
  /** How long the "current" pointer is reused, in ms (default 30 s). */
  pointerTtl?: number;
  /** Retries of a failed request (default 3). */
  retries?: number;
  /** First retry delay in ms, doubled each time; the wait is random below it (default 200). */
  retryDelay?: number;
  /** A request gives up after this many ms (default 10 s); a Retry-After longer than it is not waited for. */
  timeout?: number;
  /** Most objects kept in the cache (default 500). */
  cacheSize?: number;
  fetch?: typeof fetch;
}

/** What to read of a view selectively. Give one of them. */
export interface Selection {
  /** Child subtrees of the root (or items of a collection) by path. */
  subtrees?: string[];
  /** Levels 0..depth of the tree. */
  depth?: number;
  /** Field groups (each node keeps only these groups' fields). */
  groups?: string[];
}

/**
 * The view types that `foligraph types` writes, as its `Views`: for each view, its document and the names of its variants.
 * Written as a mapped type so that a generated interface fits it as it is.
 */
export type ViewTypes<V> = { [K in keyof V]: { document: unknown; variants: string } };

/** Without generated types: any view name and variant, a tree of untyped fields. */
export interface AnyViews {
  [name: string]: { document: ViewDocument; variants: string };
}

/**
 * A client of the views of one prefix. Given the generated `Views` (`createClient<Views>(…)`), a view's name and its
 * variants are checked, and each read gives the document of that view: its types, fields and relations.
 */
export interface Client<V extends ViewTypes<V> = AnyViews> {
  /** A whole variant ("full" by default) in one request. */
  view<N extends keyof V & string>(name: N, variant?: V[N]['variants']): Promise<V[N]['document']>;
  /** The manifest plus only the fragments the selection needs, assembled into a tree. */
  select<N extends keyof V & string>(name: N, selection: Selection): Promise<V[N]['document']>;
  /** The variants and fragments a view offers. */
  manifest(name: keyof V & string): Promise<Manifest>;
  /** The active Publication (branch, commit, date). */
  publication(): Promise<{ publication: string; branch: string; commit: string; createdAt: string }>;
  /** Forgets the pointer, so the next read sees a new Publication at once. */
  refresh(): void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * The text without the slashes at its end (and at its start, unless start is false), in linear time: a regular
 * expression such as /\/+$/ takes time quadratic in the length of a text with many slashes not at its end.
 */
export function trimSlashes(text: string, start = true): string {
  let from = 0;
  let to = text.length;
  while (start && from < to && text.charCodeAt(from) === 47) from++;
  while (to > from && text.charCodeAt(to - 1) === 47) to--;
  return text.slice(from, to);
}

export function createClient<V extends ViewTypes<V> = AnyViews>(options: ClientOptions): Client<V> {
  const {
    prefix = 'main',
    pointerTtl = 30_000,
    retries = 3,
    retryDelay = 200,
    timeout = 10_000,
    cacheSize = 500,
  } = options;
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  const base = `${trimSlashes(options.baseUrl, false)}/${trimSlashes(prefix)}/`;
  const cache = new Map<string, Promise<unknown>>();
  let pointer: { at: number; value: Promise<Pointer> } | undefined;

  const get = async (key: string, notFound: () => NotFoundError): Promise<unknown> => {
    const url = base + key;
    for (let attempt = 0; ; attempt++) {
      let res: Response | undefined;
      let wait = 0;
      const abort = new AbortController();
      const timer = setTimeout(() => abort.abort(), timeout);
      try {
        res = await doFetch(url, { headers: { accept: 'application/json' }, signal: abort.signal });
        if (res.ok) return await res.json();
      } catch (e) {
        if (attempt >= retries) throw e; // network error or timeout, retries spent
        res = undefined;
      } finally {
        clearTimeout(timer);
      }
      if (res) {
        // S3 answers 403 for a missing key when listing is not allowed.
        if (res.status === 404 || res.status === 403) throw notFound();
        const after = res.headers.get('retry-after');
        wait = after ? (/^\d+$/.test(after) ? +after * 1000 : Date.parse(after) - Date.now()) || 0 : 0;
        if ((res.status !== 408 && res.status !== 429 && res.status < 500) || attempt >= retries || wait > timeout) throw new RequestError(url, res.status);
      }
      await sleep(Math.max(wait, Math.random() * retryDelay * 2 ** attempt));
    }
  };

  const object = <T>(key: string, notFound: () => NotFoundError): Promise<T> => {
    let p = cache.get(key);
    if (p) {
      cache.delete(key);
      cache.set(key, p); // keep recently used last
    } else {
      p = get(key, notFound);
      p.catch(() => cache.delete(key));
      cache.set(key, p);
      if (cache.size > cacheSize) cache.delete(cache.keys().next().value!);
    }
    return p as Promise<T>;
  };

  const current = (): Promise<Pointer> => {
    if (!pointer || Date.now() - pointer.at > pointerTtl) {
      const value = (get('current.json', () => new NotFoundError('publication', prefix)) as Promise<Pointer>).then((p) => {
        if (!FORMATS.includes(p.format ?? 1)) throw new UnsupportedFormatError(p.format!);
        return p;
      });
      value.catch(() => (pointer = undefined));
      pointer = { at: Date.now(), value };
    }
    return pointer.value;
  };

  const entryOf = async (name: string) => {
    const p = await current();
    const v = p.views[name];
    if (!v) throw new NotFoundError('view', name);
    return v;
  };

  const manifest = async (name: string) =>
    object<Manifest>((await entryOf(name)).manifest, () => new NotFoundError('view', name));

  const fragment = <T>(m: Manifest, f: FragmentInfo) =>
    object<T>(f.object, () => new NotFoundError('fragment', String(f.at), `fragment "${f.at}" of view "${m.view}" not found`));

  const pick = (m: Manifest, kind: FragmentInfo['kind'], at: string | number) => {
    const f = m.fragments.find((x) => x.kind === kind && x.at === at);
    if (!f) throw new NotFoundError('fragment', String(at), `view "${m.view}" has no ${kind} fragment "${at}"`);
    return f;
  };

  const client: Client = {
    async view(name, variant = 'full') {
      const v = await entryOf(name);
      const key = v.variants[variant];
      if (!key) throw new NotFoundError('variant', variant, `view "${name}" has no variant "${variant}"`);
      return object(key, () => new NotFoundError('variant', variant, `variant "${variant}" of view "${name}" not found`));
    },

    async select(name, sel) {
      const m = await manifest(name);
      if (sel.subtrees) {
        const parts = await Promise.all(sel.subtrees.map((s) => fragment<ViewNode>(m, pick(m, 'subtree', s))));
        return (m.shape === 'collection' ? parts : { ...m.root!, children: parts }) as ViewDocument;
      }
      if (sel.depth !== undefined) {
        const levels = await Promise.all(
          Array.from({ length: sel.depth + 1 }, (_, i) => i)
            .filter((i) => m.fragments.some((f) => f.kind === 'depth' && f.at === i))
            .map((i) => fragment<{ nodes: (ViewNode & { parent?: string })[] }>(m, pick(m, 'depth', i))),
        );
        if (!levels.length) throw new NotFoundError('fragment', 'depth:0', `view "${name}" is not fragmented by depth`);
        const byPath = new Map<string, ViewNode>();
        const roots: ViewNode[] = [];
        for (const level of levels) {
          for (const { parent, ...node } of level.nodes) {
            const n: ViewNode = { ...node };
            byPath.set(n.path, n);
            const p = parent !== undefined ? byPath.get(parent) : undefined;
            if (p) (p.children ??= []).push(n);
            else roots.push(n);
          }
        }
        return (m.shape === 'collection' ? roots : roots[0]!) as ViewDocument;
      }
      if (sel.groups) {
        const [structure, ...groups] = await Promise.all([
          fragment<StructureNode | StructureNode[]>(m, pick(m, 'structure', '')),
          ...sel.groups.map((g) =>
            fragment<{ fields: Record<string, Record<string, unknown>>; relations?: Record<string, NonNullable<ViewNode['relations']>> }>(m, pick(m, 'fields', g)),
          ),
        ]);
        const build = (s: StructureNode): ViewNode => {
          const n: ViewNode = { path: s.path, type: s.type, fields: {} };
          for (const g of groups) {
            const { body, ...rest } = g.fields[s.path] ?? {};
            Object.assign(n.fields, rest);
            if (typeof body === 'string') n.body = body;
            const rel = g.relations?.[s.path];
            if (rel) n.relations = { ...n.relations, ...rel };
          }
          if (s.children) n.children = s.children.map(build);
          return n;
        };
        return (Array.isArray(structure) ? structure.map(build) : build(structure)) as ViewDocument;
      }
      throw new Error('select() needs subtrees, depth or groups');
    },

    manifest,

    async publication() {
      const { views: _views, format: _format, ...rest } = await current();
      return rest;
    },

    refresh() {
      pointer = undefined;
    },
  };
  // The reads are the same for any view types; only what they are said to give differs.
  return client as unknown as Client<V>;
}
