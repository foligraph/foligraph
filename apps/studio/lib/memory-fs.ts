/** Files in memory: the demo's working copy, and a version of the content that is not checked out. */
import { FsNotFoundError, joinPath, parentPath, type DirEntry, type FileSystem } from '@foligraph/core';

/**
 * An in-memory FileSystem indexed by folder (core's MemoryFileSystem scans
 * every file on each list(), too slow for a 10,000-entry snapshot).
 */
export class FolderedFiles implements FileSystem {
  private files = new Map<string, string>();
  private dirs = new Map<string, Map<string, DirEntry['kind']>>([['', new Map()]]);

  constructor(initial: Record<string, string>) {
    for (const [p, text] of Object.entries(initial)) this.put(joinPath(p), text);
  }
  private ensureDir(d: string) {
    while (!this.dirs.has(d)) {
      this.dirs.set(d, new Map());
      const parent = parentPath(d);
      this.ensureDir(parent);
      this.dirs.get(parent)!.set(d.slice(d.lastIndexOf('/') + 1), 'directory');
      d = parent;
    }
  }
  private put(p: string, text: string) {
    const dir = parentPath(p);
    this.ensureDir(dir);
    this.dirs.get(dir)!.set(p.slice(p.lastIndexOf('/') + 1), 'file');
    this.files.set(p, text);
  }
  async readText(path: string) {
    const t = this.files.get(joinPath(path));
    if (t === undefined) throw new FsNotFoundError(path);
    return t;
  }
  async readBytes(path: string) {
    return new TextEncoder().encode(await this.readText(path));
  }
  async writeText(path: string, text: string) {
    this.put(joinPath(path), text);
  }
  async list(path: string) {
    const d = this.dirs.get(joinPath(path));
    if (!d) throw new FsNotFoundError(path);
    return [...d].map(([name, kind]) => ({ name, kind })).sort((a, b) => a.name.localeCompare(b.name));
  }
  async exists(path: string) {
    const p = joinPath(path);
    return this.files.has(p) || this.dirs.has(p);
  }
  async mkdir(path: string) {
    this.ensureDir(joinPath(path));
  }
  async remove(path: string) {
    const p = joinPath(path);
    for (const k of [...this.files.keys()]) if (k === p || k.startsWith(p + '/')) this.files.delete(k);
    for (const k of [...this.dirs.keys()]) if (k === p || k.startsWith(p + '/')) this.dirs.delete(k);
    this.dirs.get(parentPath(p))?.delete(p.slice(p.lastIndexOf('/') + 1));
  }
}
