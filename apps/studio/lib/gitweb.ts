/**
 * The Studio straight from GitHub or GitLab, without the helper and
 * without a proxy: the files of a branch are downloaded through the
 * hosting's API into this browser's storage (LightningFS in IndexedDB), and
 * changes, commits and review requests go through @foligraph/studio-helper's
 * BrowserGit with the editor's own token.
 *
 * Loaded with a dynamic import: not in the first paint.
 */
import LightningFS from '@isomorphic-git/lightning-fs';
import { BrowserGit, HelperError as GitError, parseRemoteUrl, removeTree, type StoreFs } from '@foligraph/studio-helper/browser';
import { HelperError, type HelperApi } from './helper';

const FS_NAME = 'foligraph-git';

let lfs: LightningFS | null = null;
function fs(): StoreFs {
  lfs ??= new LightningFS(FS_NAME);
  return lfs as unknown as StoreFs;
}

export interface RemoteRequest {
  /** URL of the repository (GitHub or GitLab). */
  url: string;
  /** The editor's token (GitHub: a fine-grained token with Contents and Pull requests; GitLab: api). */
  token: string;
  onProgress?: (p: { phase: string; loaded: number; total?: number }) => void;
}

/** https://github.com/acme/content(.git), github.com/acme/content or git@github.com:acme/content.git, as an https URL. */
export function normalizeRepoUrl(input: string): string | null {
  let s = input.trim();
  if (!s) return null;
  if (!/^[a-z]+:\/\//i.test(s) && !/^[^@\s]+@[^:\s]+:/.test(s)) s = `https://${s}`;
  const info = parseRemoteUrl(s);
  return info ? `https://${info.host}/${info.owner}/${info.repo}` : null;
}

/** The clone's folder in the browser storage: one per repository. */
export function dirOf(url: string): string {
  const info = parseRemoteUrl(url);
  return info ? `/${info.host}/${info.owner}/${info.repo}` : `/${url.replace(/[^a-z0-9._-]+/gi, '_')}`;
}

export async function isDownloaded(url: string): Promise<boolean> {
  return BrowserGit.isDownloaded(fs(), dirOf(url));
}

/** Deletes the repository's files from this browser (edits not committed are lost). */
export async function forgetFiles(url: string): Promise<void> {
  await removeTree(fs().promises, dirOf(url));
}

/** A helper error of the package as the Studio's HelperError (status, code and the hosting's detail kept). */
function asStudioError(e: unknown): unknown {
  if (e instanceof GitError) return new HelperError(e.status, e.toApiError());
  return e;
}

const wrap = <T>(p: Promise<T>): Promise<T> => p.catch((e: unknown) => Promise.reject(asStudioError(e)));

/** The helper's operations, run in the page. */
export class GitHelper implements HelperApi {
  readonly kind = 'git' as const;
  constructor(readonly git: BrowserGit) {}

  get files() {
    return this.git.files;
  }
  session() {
    return wrap(this.git.session());
  }
  listChanges() {
    return wrap(this.git.listChanges());
  }
  startChange(req: { name: string }) {
    return wrap(this.git.startChange(req.name));
  }
  checkout(branch: string) {
    return wrap(this.git.checkout(branch));
  }
  commit(req: { message: string; paths?: string[]; push?: boolean }) {
    return wrap(this.git.commit(req));
  }
  submit(name: string, req: { title: string; body?: string }) {
    return wrap(this.git.submit(name, req));
  }
  review(name: string) {
    return wrap(this.git.review(name));
  }
  merge(name: string) {
    return wrap(this.git.merge(name));
  }
  discard(name: string) {
    return wrap(this.git.discard(name));
  }
  reopen(name: string) {
    return wrap(this.git.reopen(name));
  }
  update(name: string) {
    return wrap(this.git.update(name));
  }
  changeFiles(name: string, at: 'base' | 'head') {
    return wrap(this.git.changeFiles(name, at));
  }
  conflicts(name: string) {
    return wrap(this.git.conflicts(name));
  }
  resolve(name: string, req: { resolutions: { file: string; field: string; value: unknown }[] }) {
    return wrap(this.git.resolve(name, req));
  }
  async uploadAsset(file: File) {
    return wrap(this.git.uploadAsset(new Uint8Array(await file.arrayBuffer()), file.name, file.type));
  }
  async readAsset(key: string) {
    const bytes = await wrap(this.git.readAsset(key));
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  }
}

/** Opens the repository's files kept in this browser, downloading them first if there are none. */
export async function openRemote(req: RemoteRequest): Promise<GitHelper> {
  const url = normalizeRepoUrl(req.url);
  if (!url) throw new HelperError(400, { error: `"${req.url}" is not a GitHub or GitLab repository URL`, code: 'invalid-request' });
  const git = await wrap(
    BrowserGit.open({
      fs: fs(),
      dir: dirOf(url),
      url,
      token: req.token,
      ...(req.onProgress ? { onProgress: req.onProgress } : {}),
    }),
  );
  return new GitHelper(git);
}
