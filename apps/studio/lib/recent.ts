/**
 * The last working copy opened through the File System Access API: its
 * directory handle is kept in IndexedDB, so it can be reopened (the browser
 * asks for permission again).
 */
/** Named before the project had its name; kept, so that the folders opened before stay in the list. */
const DB = 'cms-studio';
const STORE = 'handles';
const KEY = 'recent';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveRecent(handle: FileSystemDirectoryHandle): Promise<void> {
  try {
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put(handle, KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* not essential */
  }
}

export async function loadRecent(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const db = await open();
    return await new Promise((resolve) => {
      const req = db.transaction(STORE).objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve((req.result as FileSystemDirectoryHandle | undefined) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

type PermissionHandle = FileSystemDirectoryHandle & {
  queryPermission?(d: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission?(d: { mode: 'readwrite' }): Promise<PermissionState>;
};

/** Asks the browser for read/write access to a stored handle (needs a user gesture). */
export async function grantAccess(handle: FileSystemDirectoryHandle): Promise<boolean> {
  const h = handle as PermissionHandle;
  if ((await h.queryPermission?.({ mode: 'readwrite' })) === 'granted') return true;
  return (await h.requestPermission?.({ mode: 'readwrite' })) === 'granted';
}

type PickerWindow = Window & {
  showDirectoryPicker?(o?: { mode?: 'read' | 'readwrite'; id?: string }): Promise<FileSystemDirectoryHandle>;
};

export function canPickFolder(): boolean {
  return typeof window !== 'undefined' && typeof (window as PickerWindow).showDirectoryPicker === 'function';
}

export function pickFolder(): Promise<FileSystemDirectoryHandle> {
  const w = window as PickerWindow;
  if (!w.showDirectoryPicker) throw new Error('This browser has no File System Access API');
  return w.showDirectoryPicker({ mode: 'readwrite', id: 'foligraph-working-copy' });
}

// ---------- repositories opened in this browser (through the GitHub or GitLab API) ----------

export interface RecentRemote {
  url: string;
  /** Kept only when the editor asked to remember it on this device. */
  token?: string;
}

const REMOTES = 'foligraph-studio-remotes';
const TAB_TOKENS = 'foligraph-studio-remote-tokens';

function readJson<T>(storage: Storage, key: string, fallback: T): T {
  try {
    return (JSON.parse(storage.getItem(key) ?? 'null') as T) ?? fallback;
  } catch {
    return fallback;
  }
}

/** The repositories opened here, the last first; a token not remembered is kept for this tab only. */
export function loadRemotes(): RecentRemote[] {
  if (typeof window === 'undefined') return [];
  const tab = readJson<Record<string, string>>(sessionStorage, TAB_TOKENS, {});
  return readJson<RecentRemote[]>(localStorage, REMOTES, []).map((r) => (r.token || !tab[r.url] ? r : { ...r, token: tab[r.url] }));
}

export function saveRemote(remote: RecentRemote, token: string | null): void {
  try {
    const list = readJson<RecentRemote[]>(localStorage, REMOTES, []).filter((r) => r.url !== remote.url);
    localStorage.setItem(REMOTES, JSON.stringify([remote, ...list].slice(0, 8)));
    const tab = readJson<Record<string, string>>(sessionStorage, TAB_TOKENS, {});
    if (token) tab[remote.url] = token;
    else delete tab[remote.url];
    sessionStorage.setItem(TAB_TOKENS, JSON.stringify(tab));
  } catch {
    /* not essential */
  }
}

export function forgetRemote(url: string): void {
  try {
    localStorage.setItem(REMOTES, JSON.stringify(readJson<RecentRemote[]>(localStorage, REMOTES, []).filter((r) => r.url !== url)));
    const tab = readJson<Record<string, string>>(sessionStorage, TAB_TOKENS, {});
    delete tab[url];
    sessionStorage.setItem(TAB_TOKENS, JSON.stringify(tab));
  } catch {
    /* not essential */
  }
}
