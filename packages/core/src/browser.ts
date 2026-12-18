/**
 * The FileSystem port in the browser, over the File System Access API
 * (a directory handle the user picked with showDirectoryPicker()).
 */
import { FsNotFoundError, joinPath, type DirEntry, type FileSystem } from './fs.js';

type DirHandle = FileSystemDirectoryHandle & {
  entries(): AsyncIterableIterator<[string, FileSystemHandle]>;
};

export class BrowserFileSystem implements FileSystem {
  constructor(private readonly root: FileSystemDirectoryHandle) {}

  private async dir(path: string, create = false): Promise<DirHandle> {
    let d = this.root as DirHandle;
    for (const seg of joinPath(path).split('/').filter(Boolean)) {
      try {
        d = (await d.getDirectoryHandle(seg, { create })) as DirHandle;
      } catch {
        throw new FsNotFoundError(path);
      }
    }
    return d;
  }

  private split(path: string): [string, string] {
    const p = joinPath(path);
    const i = p.lastIndexOf('/');
    return i < 0 ? ['', p] : [p.slice(0, i), p.slice(i + 1)];
  }

  private async file(path: string): Promise<File> {
    const [dir, name] = this.split(path);
    try {
      const h = await (await this.dir(dir)).getFileHandle(name);
      return await h.getFile();
    } catch {
      throw new FsNotFoundError(path);
    }
  }

  async readText(path: string) {
    return (await this.file(path)).text();
  }
  async readBytes(path: string) {
    return new Uint8Array(await (await this.file(path)).arrayBuffer());
  }
  async writeText(path: string, text: string) {
    const [dir, name] = this.split(path);
    const h = await (await this.dir(dir, true)).getFileHandle(name, { create: true });
    const w = await h.createWritable();
    await w.write(text);
    await w.close();
  }
  async list(path: string): Promise<DirEntry[]> {
    const out: DirEntry[] = [];
    for await (const [name, h] of (await this.dir(path)).entries()) {
      if (joinPath(path) === '' && name === '.git') continue;
      out.push({ name, kind: h.kind === 'directory' ? 'directory' : 'file' });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }
  async exists(path: string) {
    const [dir, name] = this.split(path);
    if (!name) return true;
    try {
      const d = await this.dir(dir);
      try {
        await d.getFileHandle(name);
        return true;
      } catch {
        await d.getDirectoryHandle(name);
        return true;
      }
    } catch {
      return false;
    }
  }
  async mkdir(path: string) {
    await this.dir(path, true);
  }
  async remove(path: string) {
    const [dir, name] = this.split(path);
    try {
      await (await this.dir(dir)).removeEntry(name, { recursive: true });
    } catch {
      /* already gone */
    }
  }
}
