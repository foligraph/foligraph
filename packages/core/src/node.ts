/** The FileSystem port on Node.js, rooted at a working copy. */
import { promises as fsp } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { FsNotFoundError, joinPath, type DirEntry, type FileSystem } from './fs.js';

export class NodeFileSystem implements FileSystem {
  readonly root: string;

  constructor(root: string) {
    this.root = resolve(root);
  }

  /** The absolute path of a repository path; refuses paths outside the root. */
  abs(path: string): string {
    const p = join(this.root, joinPath(path));
    if (p !== this.root && !p.startsWith(this.root + sep)) throw new Error(`Path outside the working copy: ${path}`);
    return p;
  }

  private async wrap<T>(path: string, f: () => Promise<T>): Promise<T> {
    try {
      return await f();
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') throw new FsNotFoundError(path);
      throw e;
    }
  }

  readText(path: string) {
    return this.wrap(path, () => fsp.readFile(this.abs(path), 'utf8'));
  }
  async readBytes(path: string) {
    return new Uint8Array(await this.wrap(path, () => fsp.readFile(this.abs(path))));
  }
  async writeText(path: string, text: string) {
    const p = this.abs(path);
    await fsp.mkdir(dirname(p), { recursive: true });
    await fsp.writeFile(p, text, 'utf8');
  }
  async list(path: string): Promise<DirEntry[]> {
    const items = await this.wrap(path, () => fsp.readdir(this.abs(path), { withFileTypes: true }));
    return items
      .filter((d) => !(path === '' && d.name === '.git'))
      .filter((d) => d.isFile() || d.isDirectory())
      .map((d): DirEntry => ({ name: d.name, kind: d.isDirectory() ? 'directory' : 'file' }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  async exists(path: string) {
    try {
      await fsp.access(this.abs(path));
      return true;
    } catch {
      return false;
    }
  }
  async mkdir(path: string) {
    await fsp.mkdir(this.abs(path), { recursive: true });
  }
  async remove(path: string) {
    await fsp.rm(this.abs(path), { recursive: true, force: true });
  }
}
