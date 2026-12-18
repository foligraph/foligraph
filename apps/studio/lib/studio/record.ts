/**
 * A file system that remembers every file as it was before it was written or
 * removed, so that an edit can be undone by putting the files back.
 */
import { FsNotFoundError, joinPath, parentPath, type FileSystem } from '@foligraph/core';

/** Files by path, with their text; null: there was no such file. */
export type Files = Map<string, string | null>;

export class Recorder implements FileSystem {
  readonly before: Files = new Map();

  /** `inner` may keep files in memory: "reread" gives one as it is now. */
  constructor(private readonly inner: FileSystem & { reread?: (path: string) => Promise<string | null> }) {}

  private async now(path: string): Promise<string | null> {
    if (this.inner.reread) return this.inner.reread(path);
    return (await this.inner.exists(path)) ? this.inner.readText(path) : null;
  }
  private async keep(path: string) {
    const p = joinPath(path);
    if (!this.before.has(p)) this.before.set(p, await this.now(p));
  }
  private async keepAll(path: string): Promise<void> {
    const p = joinPath(path);
    if (/\.(json|md)$/.test(p) && (await this.now(p)) !== null) return this.keep(p);
    let items;
    try {
      items = await this.inner.list(p);
    } catch {
      // A file, not a folder.
      return (await this.inner.exists(p)) ? this.keep(p) : undefined;
    }
    for (const it of items) await (it.kind === 'directory' ? this.keepAll(joinPath(p, it.name)) : this.keep(joinPath(p, it.name)));
  }

  async readText(path: string) {
    const text = await this.now(joinPath(path));
    if (text === null) throw new FsNotFoundError(path);
    return text;
  }
  readBytes(path: string) {
    return this.inner.readBytes(path);
  }
  async writeText(path: string, text: string) {
    await this.keep(path);
    await this.inner.writeText(path, text);
  }
  list(path: string) {
    return this.inner.list(path);
  }
  exists(path: string) {
    return this.inner.exists(path);
  }
  mkdir(path: string) {
    return this.inner.mkdir(path);
  }
  async remove(path: string) {
    await this.keepAll(path);
    await this.inner.remove(path);
  }

  /** The files it touched whose text changed, as they are now. */
  async after(): Promise<Files> {
    const now: Files = new Map();
    for (const [p, was] of this.before) {
      const is = (await this.inner.exists(p)) ? await this.inner.readText(p) : null;
      if (is === was) this.before.delete(p);
      else now.set(p, is);
    }
    return now;
  }
}

/** Puts files back as they were; a folder left empty goes too, as far up as `keep`. */
export async function restore(fs: FileSystem, files: Files, keep: string[]): Promise<void> {
  const gone: string[] = [];
  for (const [p, text] of files) {
    if (text !== null) await fs.writeText(p, text);
    else if (await fs.exists(p)) {
      await fs.remove(p);
      gone.push(p);
    }
  }
  for (const p of gone) {
    for (let d = parentPath(p); d && !keep.includes(d); d = parentPath(d)) {
      if (!(await fs.exists(d)) || (await fs.list(d)).length) break;
      await fs.remove(d);
    }
  }
}
