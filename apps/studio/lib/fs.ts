/**
 * File-system ports of the Studio: core's FileSystem over the helper's
 * /api/fs routes, and a caching layer that reads a working copy in parallel
 * before core's (sequential) readRepository walks it from memory.
 *
 * Loaded with a dynamic import, together with @foligraph/core.
 */
import { FsNotFoundError, joinPath, parentPath, type DirEntry, type FileSystem } from '@foligraph/core';
import { HelperError, type HttpHelper } from './helper';

function notFound(e: unknown, path: string): never {
  if (e instanceof HelperError && (e.status === 404 || e.code === 'not-found')) throw new FsNotFoundError(path);
  throw e;
}

/** core's FileSystem over the helper's /api/fs/* routes (repository-relative POSIX paths). */
export class HelperFileSystem implements FileSystem {
  constructor(private readonly helper: HttpHelper) {}
  readText(path: string) {
    return this.helper.fsRead(joinPath(path)).catch((e) => notFound(e, path));
  }
  readBytes(path: string) {
    return this.helper.fsReadBytes(joinPath(path)).catch((e) => notFound(e, path));
  }
  writeText(path: string, text: string) {
    return this.helper.fsWrite(joinPath(path), text);
  }
  list(path: string) {
    return this.helper.fsList(joinPath(path)).catch((e) => notFound(e, path));
  }
  /** Every listing and .json/.md text under a folder, in one request. */
  snapshot(path: string) {
    return this.helper.fsSnapshot(joinPath(path));
  }
  exists(path: string) {
    return this.helper.fsExists(joinPath(path));
  }
  mkdir(path: string) {
    return this.helper.fsMkdir(joinPath(path));
  }
  remove(path: string) {
    return this.helper.fsRemove(joinPath(path));
  }
}

/** Runs fn over items with at most n in flight. */
export async function pool<T>(items: T[], n: number, fn: (item: T) => Promise<void>): Promise<void> {
  let i = 0;
  const worker = async () => {
    while (i < items.length) {
      const item = items[i++]!;
      await fn(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
}

const TEXT_FILE = /\.(json|md)$/;

/**
 * A write-through cache over another FileSystem. prefetch() lists and reads
 * a folder tree in parallel, so that core's readRepository then runs from
 * memory (a working copy of 10,000 entries is 20,000 files).
 */
export class CachedFileSystem implements FileSystem {
  private texts = new Map<string, string>();
  private lists = new Map<string, DirEntry[]>();
  private ops = 0;

  constructor(readonly inner: FileSystem) {}

  /** core reads a cached tree in one go; yield to the browser now and then (no long tasks). */
  private async breathe() {
    if (++this.ops % 400 === 0) await new Promise((r) => setTimeout(r, 0));
  }

  clear() {
    this.texts.clear();
    this.lists.clear();
  }

  /** A file as it is now, whoever wrote it; null: there is none. */
  async reread(path: string): Promise<string | null> {
    const p = joinPath(path);
    try {
      const text = await this.inner.readText(p);
      this.texts.set(p, text);
      return text;
    } catch (e) {
      if (!(e instanceof FsNotFoundError)) throw e;
      this.texts.delete(p);
      return null;
    }
  }

  private dropLists(path: string) {
    // The folder itself and its ancestors may have gained or lost an item.
    let d = path;
    while (true) {
      this.lists.delete(d);
      if (d === '') break;
      d = parentPath(d);
    }
  }

  async readText(path: string) {
    const p = joinPath(path);
    const hit = this.texts.get(p);
    if (hit !== undefined) {
      await this.breathe();
      return hit;
    }
    const text = await this.inner.readText(p);
    this.texts.set(p, text);
    return text;
  }
  readBytes(path: string) {
    return this.inner.readBytes(joinPath(path));
  }
  async writeText(path: string, text: string) {
    const p = joinPath(path);
    await this.inner.writeText(p, text);
    this.texts.set(p, text);
    this.dropLists(parentPath(p));
  }
  async list(path: string) {
    const p = joinPath(path);
    const hit = this.lists.get(p);
    if (hit) {
      await this.breathe();
      return hit;
    }
    const items = await this.inner.list(p);
    this.lists.set(p, items);
    return items;
  }
  async exists(path: string) {
    const p = joinPath(path);
    if (this.texts.has(p) || this.lists.has(p)) return true;
    const parent = this.lists.get(parentPath(p));
    if (parent && p !== '') {
      const name = p.slice(p.lastIndexOf('/') + 1);
      return parent.some((e) => e.name === name);
    }
    return this.inner.exists(p);
  }
  async mkdir(path: string) {
    const p = joinPath(path);
    await this.inner.mkdir(p);
    this.dropLists(parentPath(p));
    this.lists.delete(p);
  }
  async remove(path: string) {
    const p = joinPath(path);
    await this.inner.remove(p);
    for (const k of [...this.texts.keys()]) if (k === p || k.startsWith(p + '/')) this.texts.delete(k);
    for (const k of [...this.lists.keys()]) if (k === p || k.startsWith(p + '/')) this.lists.delete(k);
    this.dropLists(parentPath(p));
  }

  /** Lists the tree under dir and reads its .json / .md files, in parallel. */
  async prefetch(dir: string, onProgress?: (done: number, total: number) => void): Promise<void> {
    // The helper's snapshot route reads the whole tree in one request.
    if (this.inner instanceof HelperFileSystem) {
      try {
        const snap = await this.inner.snapshot(dir);
        for (const [d, items] of Object.entries(snap.dirs)) this.lists.set(joinPath(d), items);
        for (const [f, text] of Object.entries(snap.files)) this.texts.set(joinPath(f), text);
        const n = Object.keys(snap.files).length;
        onProgress?.(n, n);
        return;
      } catch {
        /* an older helper: list and read file by file */
      }
    }
    const files: string[] = [];
    let level = [joinPath(dir)];
    while (level.length) {
      const next: string[] = [];
      await pool(level, 16, async (d) => {
        let items: DirEntry[];
        try {
          items = await this.list(d);
        } catch (e) {
          if (e instanceof FsNotFoundError) return;
          throw e;
        }
        for (const it of items) {
          const p = d ? `${d}/${it.name}` : it.name;
          if (it.kind === 'directory') next.push(p);
          else if (TEXT_FILE.test(it.name) && !this.texts.has(p)) files.push(p);
        }
      });
      level = next;
    }
    let done = 0;
    onProgress?.(0, files.length);
    await pool(files, 24, async (f) => {
      try {
        await this.readText(f);
      } catch {
        /* core reports unreadable files itself */
      }
      done++;
      if (done % 200 === 0 || done === files.length) onProgress?.(done, files.length);
    });
  }
}
