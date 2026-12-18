/**
 * Where Publications and Assets are stored: an S3 bucket (s3://bucket/prefix)
 * or, for local runs and tests, a folder (file:///path or a plain path).
 */
import { promises as fsp } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import {
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';

export interface StoredObject {
  key: string;
  lastModified: Date;
}

export interface PutOptions {
  contentType?: string;
  cacheControl?: string;
}

export interface Store {
  readonly url: string;
  get(key: string): Promise<string | undefined>;
  has(key: string): Promise<boolean>;
  put(key: string, body: string | Uint8Array, options?: PutOptions): Promise<void>;
  list(prefix: string): AsyncIterable<StoredObject>;
  delete(keys: string[]): Promise<void>;
}

export class FolderStore implements Store {
  readonly root: string;
  constructor(root: string) {
    this.root = resolve(root);
  }
  get url() {
    return `file://${this.root}`;
  }
  private abs(key: string) {
    const p = join(this.root, key);
    if (!p.startsWith(this.root + sep)) throw new Error(`Key outside the store: ${key}`);
    return p;
  }
  async get(key: string) {
    try {
      return await fsp.readFile(this.abs(key), 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw e;
    }
  }
  async has(key: string) {
    try {
      await fsp.access(this.abs(key));
      return true;
    } catch {
      return false;
    }
  }
  async put(key: string, body: string | Uint8Array) {
    const p = this.abs(key);
    await fsp.mkdir(dirname(p), { recursive: true });
    // Write beside and rename: a reader never sees a half-written file.
    const tmp = `${p}.${process.pid}.tmp`;
    await fsp.writeFile(tmp, body);
    await fsp.rename(tmp, p);
  }
  async *list(prefix: string): AsyncIterable<StoredObject> {
    const start = prefix ? this.abs(prefix) : this.root;
    const walk = async function* (dir: string): AsyncIterable<string> {
      let items;
      try {
        items = await fsp.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const i of items) {
        const p = join(dir, i.name);
        if (i.isDirectory()) yield* walk(p);
        else yield p;
      }
    };
    for await (const p of walk(start)) {
      const stat = await fsp.stat(p);
      yield { key: relative(this.root, p).split(sep).join('/'), lastModified: stat.mtime };
    }
  }
  async delete(keys: string[]) {
    for (const k of keys) await fsp.rm(this.abs(k), { force: true });
  }
}

/**
 * S3 calls give up and retry as the ADR "Outside outages fail fast" decides: a connection within 5 s,
 * an answer within 30 s, and the AWS SDK's standard retries (exponential backoff with jitter) up to
 * 4 attempts in all. A publish that still fails leaves the pointer as it was and can be run again.
 */
export const S3_CLIENT_OPTIONS = { maxAttempts: 4, requestHandler: { connectionTimeout: 5_000, requestTimeout: 30_000 } } as const;

export class S3Store implements Store {
  constructor(
    readonly bucket: string,
    readonly prefix: string,
    readonly client: S3Client = new S3Client(S3_CLIENT_OPTIONS),
  ) {}
  get url() {
    return `s3://${this.bucket}/${this.prefix}`;
  }
  private k(key: string) {
    return this.prefix ? `${this.prefix}/${key}` : key;
  }
  async get(key: string) {
    try {
      const r = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: this.k(key) }));
      return await r.Body!.transformToString('utf8');
    } catch (e) {
      if (isMissing(e)) return undefined;
      throw e;
    }
  }
  async has(key: string) {
    try {
      await this.client.send(new HeadObjectCommand({ Bucket: this.bucket, Key: this.k(key) }));
      return true;
    } catch (e) {
      if (isMissing(e)) return false;
      throw e;
    }
  }
  async put(key: string, body: string | Uint8Array, options: PutOptions = {}) {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: this.k(key),
        Body: body,
        ContentType: options.contentType,
        CacheControl: options.cacheControl,
      }),
    );
  }
  async *list(prefix: string): AsyncIterable<StoredObject> {
    let token: string | undefined;
    const full = this.k(prefix);
    do {
      const r = await this.client.send(
        new ListObjectsV2Command({ Bucket: this.bucket, Prefix: full, ContinuationToken: token }),
      );
      for (const o of r.Contents ?? []) {
        const key = this.prefix ? o.Key!.slice(this.prefix.length + 1) : o.Key!;
        yield { key, lastModified: o.LastModified ?? new Date(0) };
      }
      token = r.IsTruncated ? r.NextContinuationToken : undefined;
    } while (token);
  }
  async delete(keys: string[]) {
    for (let i = 0; i < keys.length; i += 1000) {
      const batch = keys.slice(i, i + 1000);
      await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: batch.map((k) => ({ Key: this.k(k) })), Quiet: true },
        }),
      );
    }
  }
}

function isMissing(e: unknown): boolean {
  const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
  return err.name === 'NoSuchKey' || err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404;
}

/** A store from a URL: s3://bucket/prefix, file:///path or a plain folder path. */
export function openStore(url: string, base = process.cwd()): Store {
  if (url.startsWith('s3://')) {
    const [bucket, ...rest] = url.slice(5).split('/');
    if (!bucket) throw new Error(`No bucket in ${url}`);
    return new S3Store(bucket, rest.filter(Boolean).join('/'));
  }
  if (url.startsWith('file://')) return new FolderStore(new URL(url).pathname);
  return new FolderStore(resolve(base, url));
}

/** A store seen under a key prefix (e.g. "main" or "preview/<change>"). */
export function scoped(store: Store, prefix: string): Store {
  const p = (k: string) => (prefix ? `${prefix}/${k}` : k);
  return {
    url: `${store.url}/${prefix}`,
    get: (k) => store.get(p(k)),
    has: (k) => store.has(p(k)),
    put: (k, b, o) => store.put(p(k), b, o),
    async *list(sub) {
      for await (const o of store.list(p(sub))) yield { ...o, key: o.key.slice(prefix.length + 1) };
    },
    delete: (keys) => store.delete(keys.map(p)),
  };
}
