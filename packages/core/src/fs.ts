/**
 * The file-system port of the content format. Node.js (CLI, Studio helper,
 * MCP server) and the browser (Studio, File System Access API) each
 * implement it. Paths are POSIX, relative to the working copy's root.
 */
export interface DirEntry {
  name: string;
  kind: 'file' | 'directory';
}

export interface FileSystem {
  readText(path: string): Promise<string>;
  readBytes(path: string): Promise<Uint8Array>;
  writeText(path: string, text: string): Promise<void>;
  /** Lists a directory; throws NotFound if it does not exist. */
  list(path: string): Promise<DirEntry[]>;
  exists(path: string): Promise<boolean>;
  mkdir(path: string): Promise<void>;
  /** Removes a file or a directory with everything in it. */
  remove(path: string): Promise<void>;
}

export class FsNotFoundError extends Error {
  constructor(public readonly path: string) {
    super(`Not found: ${path}`);
    this.name = 'FsNotFoundError';
  }
}

/**
 * The text without the slashes at its end, in linear time. A regular expression such as /\/+$/ backtracks on a
 * text with many slashes not at its end and takes time quadratic in its length (CodeQL js/polynomial-redos).
 */
export function trimTrailingSlashes(text: string): string {
  let end = text.length;
  while (end > 0 && text.charCodeAt(end - 1) === 47) end--;
  return text.slice(0, end);
}

/** The text without the slashes at its start and its end, in linear time (see trimTrailingSlashes). */
export function trimSlashes(text: string): string {
  let start = 0;
  while (start < text.length && text.charCodeAt(start) === 47) start++;
  return trimTrailingSlashes(text.slice(start));
}

export function joinPath(...parts: string[]): string {
  const out: string[] = [];
  for (const part of parts) {
    for (const seg of part.split('/')) {
      if (seg === '' || seg === '.') continue;
      if (seg === '..') out.pop();
      else out.push(seg);
    }
  }
  return out.join('/');
}

export function parentPath(path: string): string {
  const i = path.lastIndexOf('/');
  return i < 0 ? '' : path.slice(0, i);
}

export function baseName(path: string): string {
  const i = path.lastIndexOf('/');
  return i < 0 ? path : path.slice(i + 1);
}

/** An in-memory file system, for tests and the Studio's previews. */
export class MemoryFileSystem implements FileSystem {
  private files = new Map<string, Uint8Array>();
  private dirs = new Set<string>(['']);

  constructor(initial: Record<string, string | Uint8Array> = {}) {
    for (const [p, c] of Object.entries(initial)) {
      this.put(p, typeof c === 'string' ? new TextEncoder().encode(c) : c);
    }
  }

  private put(path: string, bytes: Uint8Array) {
    const p = joinPath(path);
    this.files.set(p, bytes);
    let d = parentPath(p);
    while (true) {
      this.dirs.add(d);
      if (d === '') break;
      d = parentPath(d);
    }
  }

  async readText(path: string) {
    return new TextDecoder().decode(await this.readBytes(path));
  }
  async readBytes(path: string) {
    const f = this.files.get(joinPath(path));
    if (!f) throw new FsNotFoundError(path);
    return f;
  }
  async writeText(path: string, text: string) {
    this.put(path, new TextEncoder().encode(text));
  }
  async list(path: string) {
    const p = joinPath(path);
    if (!this.dirs.has(p)) throw new FsNotFoundError(path);
    const prefix = p === '' ? '' : p + '/';
    const out = new Map<string, DirEntry>();
    for (const f of this.files.keys()) {
      if (f.startsWith(prefix)) {
        const rest = f.slice(prefix.length);
        if (!rest.includes('/')) out.set(rest, { name: rest, kind: 'file' });
      }
    }
    for (const d of this.dirs) {
      if (d !== p && d.startsWith(prefix)) {
        const rest = d.slice(prefix.length);
        if (!rest.includes('/')) out.set(rest, { name: rest, kind: 'directory' });
      }
    }
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name));
  }
  async exists(path: string) {
    const p = joinPath(path);
    return this.files.has(p) || this.dirs.has(p);
  }
  async mkdir(path: string) {
    let d = joinPath(path);
    while (true) {
      this.dirs.add(d);
      if (d === '') break;
      d = parentPath(d);
    }
  }
  async remove(path: string) {
    const p = joinPath(path);
    this.files.delete(p);
    for (const f of [...this.files.keys()]) if (f.startsWith(p + '/')) this.files.delete(f);
    for (const d of [...this.dirs]) if (d === p || d.startsWith(p + '/')) this.dirs.delete(d);
  }
}
