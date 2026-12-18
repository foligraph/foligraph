/**
 * AssetUploader: stores a binary asset in the object storage named by
 * foligraph.config.json (assets.store = s3://bucket/prefix) with the editor's own
 * AWS credentials (profile / default provider chain), under the key
 * "<sha256 hex>.<ext>" of its content. The asset field holds only that key.
 */
import { createHash } from 'node:crypto';
import { ASSET_KEY } from '@foligraph/core';
import type { AssetUploaded } from './api.js';
import { HelperError } from './errors.js';

/** What the Studio needs of an asset store, a bucket or a folder. */
export interface Assets {
  /** Assets can be read and uploaded now (cloud credentials resolve). */
  available(): Promise<boolean>;
  upload(bytes: Uint8Array, name: string, contentType?: string): Promise<AssetUploaded>;
  /** The bytes at a content-hash key; undefined when the store does not hold it. */
  read(key: string): Promise<Uint8Array | undefined>;
}

/** Refuses anything that is not a content-hash key, so that a key can never name another file or object. */
export function assertAssetKey(key: string): void {
  if (!ASSET_KEY.test(key)) throw new HelperError('Not an asset key: 64 hex digits and an extension', { status: 400, code: 'invalid-request' });
}

/** Whether the bytes are those the key was made from. */
export const matchesKey = (bytes: Uint8Array, key: string): boolean => createHash('sha256').update(bytes).digest('hex') === key.slice(0, 64);

/** The part of an S3 client the uploader uses (the real S3Client, or a fake in tests). */
export interface S3Like {
  send(command: unknown): Promise<unknown>;
}

export interface AssetStore {
  bucket: string;
  /** Key prefix without a trailing slash ("" for the bucket root). */
  prefix: string;
}

export interface AssetUploaderOptions {
  /** foligraph.config.json assets.store, e.g. s3://acme-assets/assets */
  store: string;
  /** An S3 client to use instead of one made from the editor's AWS credentials. */
  client?: S3Like;
  /** The AWS profile (default: AWS_PROFILE or "default"). */
  profile?: string;
  region?: string;
  /** Checks that AWS credentials resolve (default: the AWS default provider chain). */
  credentialsCheck?: () => Promise<boolean>;
}

export function parseAssetStore(store: string): AssetStore {
  const m = /^s3:\/\/([a-z0-9][a-z0-9.-]{1,61}[a-z0-9])(?:\/(.*))?$/.exec(store.trim());
  if (!m) throw new HelperError(`Unsupported asset store "${store}": use s3://bucket/prefix or a folder`, { status: 500, code: 'asset-store' });
  return { bucket: m[1]!, prefix: (m[2] ?? '').replace(/^\/+|\/+$/g, '') };
}

/** The lower-case extension of a file name, as asset keys use it ("" if none). */
export function assetExtension(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? '';
  const i = base.lastIndexOf('.');
  if (i <= 0) return '';
  return base
    .slice(i + 1)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** The content-hash key of an asset: "<sha256 hex>.<ext>". */
export function assetKey(bytes: Uint8Array, name: string): string {
  const hex = createHash('sha256').update(bytes).digest('hex');
  const ext = assetExtension(name);
  return ext ? `${hex}.${ext}` : hex;
}

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  pdf: 'application/pdf',
  zip: 'application/zip',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  mp4: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  woff: 'font/woff',
  woff2: 'font/woff2',
  ttf: 'font/ttf',
  otf: 'font/otf',
  txt: 'text/plain',
  csv: 'text/csv',
  json: 'application/json',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

export function contentTypeOf(name: string): string {
  return MIME[assetExtension(name)] ?? 'application/octet-stream';
}

function statusOf(e: unknown): number | undefined {
  return (e as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
}

export class AssetUploader implements Assets {
  readonly store: AssetStore;
  private readonly options: AssetUploaderOptions;
  private client: Promise<S3Like> | undefined;

  constructor(options: AssetUploaderOptions) {
    this.options = options;
    this.store = parseAssetStore(options.store);
    if (options.client) this.client = Promise.resolve(options.client);
  }

  /** The object key in the bucket of an asset key. */
  objectKey(key: string): string {
    return this.store.prefix ? `${this.store.prefix}/${key}` : key;
  }

  private async s3(): Promise<S3Like> {
    this.client ??= (async () => {
      const [{ S3Client }, { fromNodeProviderChain }] = await Promise.all([
        import('@aws-sdk/client-s3'),
        import('@aws-sdk/credential-providers'),
      ]);
      const credentials = fromNodeProviderChain(this.options.profile ? { profile: this.options.profile } : {});
      const make = (region?: string) =>
        new S3Client({
          credentials,
          followRegionRedirects: true,
          // ADR "Outside outages fail fast": bounded waits, the SDK's standard retries with jitter.
          maxAttempts: 4,
          requestHandler: { connectionTimeout: 5_000, requestTimeout: 30_000 },
          ...(region ? { region } : {}),
          ...(this.options.profile ? { profile: this.options.profile } : {}),
        });
      let client = make(this.options.region);
      try {
        await client.config.region();
      } catch {
        client = make('us-east-1'); // no region configured: S3 redirects to the bucket's region
      }
      return client;
    })();
    return this.client;
  }

  /** AWS credentials resolve (the editor's profile or environment). */
  async available(): Promise<boolean> {
    if (this.options.client) return true;
    if (this.options.credentialsCheck) return this.options.credentialsCheck();
    try {
      const { fromNodeProviderChain } = await import('@aws-sdk/credential-providers');
      const provider = fromNodeProviderChain(this.options.profile ? { profile: this.options.profile } : {});
      const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000).unref());
      const creds = await Promise.race([provider(), timeout]);
      return !!creds.accessKeyId;
    } catch {
      return false;
    }
  }

  /** Whether the object store already holds the key (unknown counts as no). */
  async exists(key: string): Promise<boolean> {
    const { HeadObjectCommand } = await import('@aws-sdk/client-s3');
    const s3 = await this.s3();
    try {
      await s3.send(new HeadObjectCommand({ Bucket: this.store.bucket, Key: this.objectKey(key) }));
      return true;
    } catch (e) {
      const status = statusOf(e);
      const name = (e as { name?: string })?.name;
      if (status === 404 || status === 403 || name === 'NotFound' || name === 'NoSuchKey') return false;
      throw this.awsError(e, 'Could not reach the asset store');
    }
  }

  /** Uploads an asset under its content-hash key, unless that key is stored already. */
  async upload(bytes: Uint8Array, name: string, contentType?: string): Promise<AssetUploaded> {
    if (!bytes.length) throw new HelperError('The file is empty', { code: 'invalid-request' });
    const key = assetKey(bytes, name);
    const type = contentType && contentType !== 'application/octet-stream' ? contentType : contentTypeOf(name);
    if (await this.exists(key)) return { key, size: bytes.length, contentType: type, existed: true };
    const { PutObjectCommand } = await import('@aws-sdk/client-s3');
    const s3 = await this.s3();
    try {
      await s3.send(
        new PutObjectCommand({
          Bucket: this.store.bucket,
          Key: this.objectKey(key),
          Body: bytes,
          ContentType: type,
          // Content-addressed: the object at a key never changes.
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );
    } catch (e) {
      throw this.awsError(e, 'The asset store refused the upload');
    }
    return { key, size: bytes.length, contentType: type, existed: false };
  }

  /** The asset's bytes, with the editor's own credentials; undefined when the bucket does not hold the key. */
  async read(key: string): Promise<Uint8Array | undefined> {
    assertAssetKey(key);
    const { GetObjectCommand } = await import('@aws-sdk/client-s3');
    const s3 = await this.s3();
    try {
      const r = (await s3.send(new GetObjectCommand({ Bucket: this.store.bucket, Key: this.objectKey(key) }))) as { Body?: { transformToByteArray(): Promise<Uint8Array> } };
      const bytes = await r.Body?.transformToByteArray();
      return bytes && matchesKey(bytes, key) ? bytes : undefined;
    } catch (e) {
      if (statusOf(e) === 404 || (e as { name?: string })?.name === 'NoSuchKey') return undefined;
      throw this.awsError(e, 'Could not read from the asset store');
    }
  }

  private awsError(e: unknown, message: string): HelperError {
    const status = statusOf(e);
    const name = (e as { name?: string })?.name ?? '';
    const detail = `${name ? name + ': ' : ''}${(e as Error)?.message ?? String(e)}`;
    const noCreds = /credential|CredentialsProviderError|ExpiredToken|InvalidAccessKeyId|SignatureDoesNotMatch/i.test(detail);
    return new HelperError(noCreds ? 'No valid AWS credentials for the asset store (set AWS_PROFILE or run "aws sso login")' : message, {
      status: status === 403 || noCreds ? 403 : 502,
      code: noCreds ? 'no-credentials' : status === 403 ? 'asset-denied' : 'asset-store',
      detail,
    });
  }
}
