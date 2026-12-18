import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ASSET_KEY } from '@foligraph/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AssetFolder, AssetUploader, assetKey, parseAssetStore, type S3Like } from '../src/index.js';

function fakeS3(existing: Set<string>) {
  const commands: { name: string; input: Record<string, unknown> }[] = [];
  const client: S3Like = {
    async send(cmd) {
      const c = cmd as { constructor: { name: string }; input: Record<string, unknown> };
      commands.push({ name: c.constructor.name, input: c.input });
      if (c.constructor.name === 'HeadObjectCommand' && !existing.has(String(c.input.Key))) {
        throw Object.assign(new Error('NotFound'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } });
      }
      if (c.constructor.name === 'PutObjectCommand') existing.add(String(c.input.Key));
      return {};
    },
  };
  return { client, commands };
}

describe('AssetUploader', () => {
  const bytes = new TextEncoder().encode('not really a jpeg');
  const hex = createHash('sha256').update(bytes).digest('hex');

  it('keys an asset by the SHA-256 of its content and its lower-case extension', () => {
    expect(assetKey(bytes, 'hero.JPG')).toBe(`${hex}.jpg`);
    expect(assetKey(bytes, 'archive.tar.GZ')).toBe(`${hex}.gz`);
    expect(assetKey(bytes, 'README')).toBe(hex);
    expect(ASSET_KEY.test(assetKey(bytes, 'hero.JPG'))).toBe(true);
    expect(parseAssetStore('s3://acme-assets/assets/')).toEqual({ bucket: 'acme-assets', prefix: 'assets' });
    expect(parseAssetStore('s3://acme-assets')).toEqual({ bucket: 'acme-assets', prefix: '' });
    expect(() => parseAssetStore('https://example.com/x')).toThrow(/Unsupported asset store/);
  });

  it('uploads a new asset with its content type', async () => {
    const { client, commands } = fakeS3(new Set());
    const up = new AssetUploader({ store: 's3://acme-assets/assets', client });
    const r = await up.upload(bytes, 'hero.jpg');
    expect(r).toEqual({ key: `${hex}.jpg`, size: bytes.length, contentType: 'image/jpeg', existed: false });
    expect(commands.map((c) => c.name)).toEqual(['HeadObjectCommand', 'PutObjectCommand']);
    expect(commands[0]!.input).toEqual({ Bucket: 'acme-assets', Key: `assets/${hex}.jpg` });
    expect(commands[1]!.input).toMatchObject({ Bucket: 'acme-assets', Key: `assets/${hex}.jpg`, ContentType: 'image/jpeg', Body: bytes });
  });

  it('skips a key the store holds already', async () => {
    const { client, commands } = fakeS3(new Set([`assets/${hex}.png`]));
    const up = new AssetUploader({ store: 's3://acme-assets/assets', client });
    const r = await up.upload(bytes, 'logo.png', 'image/png');
    expect(r).toEqual({ key: `${hex}.png`, size: bytes.length, contentType: 'image/png', existed: true });
    expect(commands.map((c) => c.name)).toEqual(['HeadObjectCommand']);
  });

  it('reports missing credentials as such', async () => {
    const client: S3Like = {
      send: async () => {
        throw Object.assign(new Error('Could not load credentials from any providers'), { name: 'CredentialsProviderError' });
      },
    };
    const up = new AssetUploader({ store: 's3://acme-assets', client });
    await expect(up.upload(bytes, 'a.png')).rejects.toMatchObject({ code: 'no-credentials', status: 403 });
  });
});

describe('asset store: reading and folders', () => {
  const drawing = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');
  const key = `${createHash('sha256').update(drawing).digest('hex')}.svg`;
  let root: string;
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'foligraph-assets-'));
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  it('reads an asset from the bucket by its key, and only bytes the key was made from', async () => {
    const body = (bytes: Uint8Array): S3Like => ({ send: async () => ({ Body: { transformToByteArray: async () => bytes } }) });
    expect(await new AssetUploader({ store: 's3://acme-assets/assets', client: body(drawing) }).read(key)).toEqual(drawing);
    expect(await new AssetUploader({ store: 's3://acme-assets/assets', client: body(new Uint8Array([1])) }).read(key)).toBeUndefined();
    const none: S3Like = { send: async () => Promise.reject(Object.assign(new Error('none'), { name: 'NoSuchKey' })) };
    expect(await new AssetUploader({ store: 's3://acme-assets', client: none }).read(key)).toBeUndefined();
  });

  it('keeps an asset in a folder under its content-hash key and reads it back', async () => {
    const store = new AssetFolder('assets', root);
    expect(store.repoPath).toBe('assets');
    expect(await store.read(key)).toBeUndefined();
    expect(await store.upload(drawing, 'Logo.SVG')).toEqual({ key, size: drawing.length, contentType: 'image/svg+xml', existed: false });
    expect((await store.upload(drawing, 'again.svg')).existed).toBe(true);
    expect(new Uint8Array((await store.read(key))!)).toEqual(drawing);
    expect(readdirSync(join(root, 'assets'))).toEqual([key]);
  });

  it('refuses a key that is no content hash, and a file that is not what its name says', async () => {
    const store = new AssetFolder('.store', root);
    for (const bad of ['../secret', 'a.svg', `${key}/../x`, '', key.toUpperCase()]) await expect(store.read(bad), bad).rejects.toMatchObject({ status: 400 });
    await store.upload(drawing, 'a.svg');
    writeFileSync(join(root, 'secret'), 'private');
    const other = `${'0'.repeat(64)}.svg`;
    symlinkSync(join(root, 'secret'), join(root, '.store', other));
    expect(await store.read(other)).toBeUndefined();
    expect(() => new AssetFolder('.', root)).toThrow(/cannot be the repository/);
  });

  it('takes no binary file into a folder of the repository; one outside it takes any', async () => {
    const photo = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]);
    await expect(new AssetFolder('assets', root).upload(photo, 'photo.png')).rejects.toMatchObject({ code: 'binary-in-git', status: 409 });
    await expect(new AssetFolder('assets', root).upload(photo, 'photo.svg')).rejects.toMatchObject({ code: 'binary-in-git' });
    const outside = new AssetFolder(`file://${root}`, join(root, 'repo'));
    expect(outside.repoPath).toBeNull();
    expect((await outside.upload(photo, 'photo.png')).contentType).toBe('image/png');
  });
});
