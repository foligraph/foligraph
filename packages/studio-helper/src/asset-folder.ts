/**
 * AssetFolder: an asset store that is a folder (assets.store = a path
 * relative to the repository, or file:///path), for an example or a local
 * working copy without a cloud account. Files are named by their content-hash
 * key, as objects in the bucket are. A folder inside the repository takes
 * only text (an SVG drawing): binary files belong in object storage, and
 * "foligraph check" refuses them in git.
 */
import { promises as fsp } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBinaryFiles } from '@foligraph/core';
import type { AssetUploaded } from './api.js';
import { assertAssetKey, assetKey, contentTypeOf, matchesKey, type Assets } from './assets.js';
import { HelperError } from './errors.js';

export class AssetFolder implements Assets {
  readonly dir: string;
  /** The folder's path in the repository, with "/"; null for a folder outside it. */
  readonly repoPath: string | null;

  constructor(store: string, root: string) {
    this.dir = store.startsWith('file://') ? fileURLToPath(store) : resolve(root, store);
    const rel = relative(resolve(root), this.dir);
    if (rel === '') throw new HelperError('The asset store cannot be the repository itself: name a folder in it', { status: 500, code: 'asset-store' });
    this.repoPath = rel === '..' || rel.startsWith('..' + sep) || isAbsolute(rel) ? null : rel.split(sep).join('/');
  }

  async available(): Promise<boolean> {
    return true;
  }

  async read(key: string): Promise<Uint8Array | undefined> {
    assertAssetKey(key);
    let bytes: Uint8Array;
    try {
      bytes = await fsp.readFile(join(this.dir, key));
    } catch (e) {
      const code = (e as NodeJS.ErrnoException).code;
      if (code === 'ENOENT' || code === 'ENOTDIR') return undefined;
      throw e;
    }
    // The name is the hash of the content: a changed file, or a link to another one, is not the asset.
    return matchesKey(bytes, key) ? bytes : undefined;
  }

  async upload(bytes: Uint8Array, name: string, contentType?: string): Promise<AssetUploaded> {
    if (!bytes.length) throw new HelperError('The file is empty', { code: 'invalid-request' });
    if (this.repoPath && (await findBinaryFiles([name], async () => bytes)).length) {
      throw new HelperError('This repository keeps its assets in git, which takes only text files such as SVG. Set an S3 bucket as assets.store for photographs and other binary files', {
        status: 409,
        code: 'binary-in-git',
      });
    }
    const key = assetKey(bytes, name);
    const type = contentType && contentType !== 'application/octet-stream' ? contentType : contentTypeOf(name);
    if (await this.read(key)) return { key, size: bytes.length, contentType: type, existed: true };
    await fsp.mkdir(this.dir, { recursive: true });
    // Write beside and rename: a reader never sees a half-written file.
    const tmp = join(this.dir, `.${key}.${process.pid}.tmp`);
    await fsp.writeFile(tmp, bytes);
    await fsp.rename(tmp, join(this.dir, key));
    return { key, size: bytes.length, contentType: type, existed: false };
  }
}
