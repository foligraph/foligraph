/**
 * core's FileSystem over a promise file system (LightningFS in IndexedDB in
 * the browser, node:fs in tests): the files of a branch the Studio edits,
 * downloaded through the hosting API. The folder ".foligraph" keeps what
 * the files were at the last commit; it is not listed.
 */
import { FsNotFoundError, joinPath, type DirEntry, type FileSystem } from '@foligraph/core';

/** The part of fs.promises this file system uses. */
export interface PromiseFs {
  readFile(path: string, options?: { encoding?: 'utf8' } | 'utf8'): Promise<Uint8Array | string>;
  writeFile(path: string, data: string | Uint8Array, options?: { encoding?: 'utf8' } | 'utf8'): Promise<void>;
  readdir(path: string): Promise<string[]>;
  stat(path: string): Promise<{ isDirectory(): boolean; isFile(): boolean }>;
  mkdir(path: string): Promise<void>;
  unlink(path: string): Promise<void>;
  rmdir(path: string): Promise<void>;
}

export interface StoreFs {
  promises: PromiseFs;
}

const code = (e: unknown) => (e as { code?: string })?.code;
const missing = (e: unknown) => code(e) === 'ENOENT' || code(e) === 'ENOTDIR';

/** The folder of the working tree that keeps its state. */
export const STATE_DIR = '.foligraph';

export class TreeFileSystem implements FileSystem {
  readonly fs: PromiseFs;

  /** dir: the working tree's folder in that file system, e.g. "/github.com/acme/content". */
  constructor(
    fs: StoreFs,
    readonly dir: string,
  ) {
    this.fs = fs.promises;
  }

  private at(path: string): string {
    const p = joinPath(path);
    if (p.split('/')[0] === STATE_DIR) throw new Error(`Invalid path "${path}"`);
    return p ? `${this.dir}/${p}` : this.dir;
  }

  async readText(path: string): Promise<string> {
    try {
      return (await this.fs.readFile(this.at(path), 'utf8')) as string;
    } catch (e) {
      if (missing(e) || code(e) === 'EISDIR') throw new FsNotFoundError(path);
      throw e;
    }
  }

  async readBytes(path: string): Promise<Uint8Array> {
    try {
      const b = await this.fs.readFile(this.at(path));
      return typeof b === 'string' ? new TextEncoder().encode(b) : b;
    } catch (e) {
      if (missing(e) || code(e) === 'EISDIR') throw new FsNotFoundError(path);
      throw e;
    }
  }

  async writeText(path: string, text: string): Promise<void> {
    await this.writeBytes(path, text);
  }

  async writeBytes(path: string, data: string | Uint8Array): Promise<void> {
    const p = joinPath(path);
    const i = p.lastIndexOf('/');
    if (i > 0) await this.mkdir(p.slice(0, i));
    await this.fs.writeFile(this.at(p), data, typeof data === 'string' ? 'utf8' : undefined);
  }

  async list(path: string): Promise<DirEntry[]> {
    let names: string[];
    try {
      names = await this.fs.readdir(this.at(path));
    } catch (e) {
      if (missing(e)) throw new FsNotFoundError(path);
      throw e;
    }
    const top = !joinPath(path);
    const out: DirEntry[] = [];
    for (const name of names.sort()) {
      if (top && name === STATE_DIR) continue;
      try {
        const s = await this.fs.stat(`${this.at(path)}/${name}`);
        out.push({ name, kind: s.isDirectory() ? 'directory' : 'file' });
      } catch {
        // gone meanwhile
      }
    }
    return out;
  }

  async exists(path: string): Promise<boolean> {
    try {
      await this.fs.stat(this.at(path));
      return true;
    } catch {
      return false;
    }
  }

  async mkdir(path: string): Promise<void> {
    let at = this.dir;
    for (const seg of joinPath(path).split('/').filter(Boolean)) {
      at = `${at}/${seg}`;
      try {
        await this.fs.mkdir(at);
      } catch (e) {
        if (code(e) !== 'EEXIST') throw e;
      }
    }
  }

  async remove(path: string): Promise<void> {
    const p = this.at(path);
    if (p === this.dir) throw new Error('The working tree itself cannot be removed');
    await removeTree(this.fs, p);
  }
}

/** Removes a file or a folder with everything in it (gone already is fine). */
export async function removeTree(fs: PromiseFs, p: string): Promise<void> {
  let s: { isDirectory(): boolean };
  try {
    s = await fs.stat(p);
  } catch (e) {
    if (missing(e)) return;
    throw e;
  }
  if (!s.isDirectory()) {
    await fs.unlink(p);
    return;
  }
  for (const name of await fs.readdir(p)) await removeTree(fs, `${p}/${name}`);
  await fs.rmdir(p);
}
