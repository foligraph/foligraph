'use client';
/**
 * The open working copy: how it is accessed (Studio helper, File System
 * Access API, a repository's files kept in this browser through the GitHub
 * or GitLab API, or the
 * dev-only demo), the git session, and what core read
 * from it (metamodel, view definitions, content graph, findings).
 *
 * @foligraph/core is loaded with a dynamic import, so the first paint does not
 * wait for it (it brings the JSON Schema validator).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type * as CoreModule from '@foligraph/core';
import type { FoligraphConfig, Finding, Metamodel, Repository, ViewDefinition } from '@foligraph/core';
import type { CachedFileSystem } from './fs';
import { changeName, errorText, forgetToken, HttpHelper, takeToken, type ChangeSummary, type HelperApi, type Session } from './helper';
import { DEMO_ENABLED } from './env';
import { saveRecent, saveRemote } from './recent';
import type { RemoteRequest } from './gitweb';

export type Core = typeof CoreModule;
export type Mode = 'helper' | 'browser' | 'git' | 'demo';

export interface WorkspaceState {
  /** starting: before the first effect; idle: nothing open; loading: metamodel read, content loading; ready: content read. */
  status: 'starting' | 'idle' | 'connecting' | 'loading' | 'ready' | 'error';
  error: { text: string; detail?: string } | null;
  mode: Mode | null;
  /** Display name of the working copy. */
  name: string;
  core: Core | null;
  fs: CachedFileSystem | null;
  helper: HelperApi | null;
  session: Session | null;
  changes: ChangeSummary[] | null;
  config: FoligraphConfig | null;
  metamodel: Metamodel | null;
  views: Record<string, ViewDefinition>;
  repo: Repository | null;
  findings: Finding[] | null;
  progress: { done: number; total: number } | null;
  /** Bumped on every full (re)load of the working copy: open editors re-read their files. */
  epoch: number;
}

export interface Workspace extends WorkspaceState {
  connectHelper(token: string): Promise<void>;
  openFolder(handle: FileSystemDirectoryHandle): Promise<boolean>;
  /** Opens a GitHub or GitLab repository in this browser, through its API with the editor's token. */
  openRemote(req: RemoteRequest & { remember?: boolean }): Promise<boolean>;
  openDemo(): Promise<void>;
  close(): void;
  /** Re-reads everything (after a branch switch, a merge from main, a resolution). */
  reloadAll(): Promise<void>;
  /** Re-reads the repository from the cache after the Studio's own writes, and re-validates. */
  refreshRepo(): Promise<void>;
  refreshSession(): Promise<void>;
  /** Commits (and pushes) the given files on the change branch; returns the text to show. */
  commit(message: string, paths?: string[]): Promise<string>;
  /** Editing is allowed (not on main with the helper). */
  canEdit: boolean;
  readOnlyReason: string | null;
  /** The current Change (from the branch), if on a change branch. */
  currentChange: string | null;
  /** The state as it is now, for work that goes on across renders. */
  latest(): WorkspaceState & { canEdit: boolean; currentChange: string | null };
}

const initial: WorkspaceState = {
  status: 'idle',
  error: null,
  mode: null,
  name: '',
  core: null,
  fs: null,
  helper: null,
  session: null,
  changes: null,
  config: null,
  metamodel: null,
  views: {},
  repo: null,
  findings: null,
  progress: null,
  epoch: 0,
};

const Ctx = createContext<Workspace | null>(null);

export function useWorkspace(): Workspace {
  const ws = useContext(Ctx);
  if (!ws) throw new Error('useWorkspace outside WorkspaceProvider');
  return ws;
}

const onMain = (s: WorkspaceState) => !!s.helper && !!s.session && s.session.branch === s.session.mainBranch;
const editable = (s: WorkspaceState) => (s.status === 'loading' || s.status === 'ready') && !onMain(s);

const loadCore = () => import('@foligraph/core');
const loadFs = () => import('./fs');

function baseName(p: string) {
  const parts = p.split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? p;
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WorkspaceState>({ ...initial, status: 'starting' });
  // Ahead of what is rendered: work that goes on across renders reads it.
  const ref = useRef(state);
  const gen = useRef(0);
  const checks = useRef(0);

  const patch = useCallback((p: Partial<WorkspaceState>, g?: number) => {
    if (g !== undefined && g !== gen.current) return;
    ref.current = { ...ref.current, ...p };
    setState(ref.current);
  }, []);

  /** Reads metamodel and views first (the editor can start), then the whole content tree. */
  const load = useCallback(
    async (fs: CachedFileSystem, core: Core, g: number) => {
      fs.clear();
      patch({ epoch: ref.current.epoch + 1 }, g);
      try {
        const config = await core.readConfig(fs);
        await Promise.all([fs.prefetch(config.typesDir), fs.prefetch(config.viewsDir)]);
        const [mm, vw] = await Promise.all([core.readMetamodel(fs, config), core.readViews(fs, config)]);
        patch({ config, metamodel: mm.metamodel, views: vw.views, status: 'loading', repo: null, findings: null }, g);
        await fs.prefetch(config.contentDir, (done, total) => patch({ progress: { done, total } }, g));
        const repo = await core.readRepository(fs);
        if (g !== gen.current) return;
        // Let the tree and editor paint before the (synchronous) validation of every entry.
        await new Promise((r) => setTimeout(r, 0));
        const findings = core.validateRepository(repo);
        patch(
          { repo, config: repo.config, metamodel: repo.metamodel, views: repo.views, findings, status: 'ready', progress: null },
          g,
        );
      } catch (e) {
        patch({ status: 'error', error: errorText(e), progress: null }, g);
      }
    },
    [patch],
  );

  const refreshSession = useCallback(async () => {
    const { helper } = ref.current;
    if (!helper) return;
    const g = gen.current;
    try {
      const [session, changes] = await Promise.all([helper.session(), helper.listChanges().catch(() => null)]);
      patch(changes ? { session, changes } : { session }, g);
    } catch (e) {
      patch({ error: errorText(e) }, g);
    }
  }, [patch]);

  const connectHelper = useCallback(
    async (token: string) => {
      const g = ++gen.current;
      patch({ ...initial, status: 'connecting', mode: 'helper' });
      try {
        const helper = new HttpHelper(token);
        const [core, fsMod, session] = await Promise.all([loadCore(), loadFs(), helper.session()]);
        const fs = new fsMod.CachedFileSystem(new fsMod.HelperFileSystem(helper));
        patch({ core, fs, helper, session, name: baseName(session.root) }, g);
        helper.listChanges().then((changes) => patch({ changes }, g), () => undefined);
        await load(fs, core, g);
      } catch (e) {
        patch({ status: 'error', error: errorText(e) }, g);
      }
    },
    [load, patch],
  );

  const openFolder = useCallback(
    async (handle: FileSystemDirectoryHandle) => {
      const g = ++gen.current;
      patch({ ...initial, status: 'connecting', mode: 'browser', name: handle.name });
      try {
        const [core, fsMod, browser] = await Promise.all([loadCore(), loadFs(), import('@foligraph/core/browser')]);
        const fs = new fsMod.CachedFileSystem(new browser.BrowserFileSystem(handle));
        const config = await core.readConfig(fs);
        const types = await fs.list(config.typesDir).catch(() => []);
        if (!types.some((t) => t.kind === 'file' && t.name.endsWith('.json'))) {
          patch(
            {
              ...initial,
              status: 'error',
              error: { text: `"${handle.name}" is not a content repository: it has no Content Types (${config.typesDir}/*.json).` },
            },
            g,
          );
          return false;
        }
        void saveRecent(handle);
        patch({ core, fs }, g);
        await load(fs, core, g);
        return true;
      } catch (e) {
        patch({ ...initial, status: 'error', error: errorText(e) }, g);
        return false;
      }
    },
    [load, patch],
  );

  const openRemote = useCallback(
    async (req: RemoteRequest & { remember?: boolean }) => {
      const g = ++gen.current;
      patch({ ...initial, status: 'connecting', mode: 'git', name: req.url });
      try {
        const [core, fsMod, gitweb] = await Promise.all([loadCore(), loadFs(), import('./gitweb')]);
        const helper = await gitweb.openRemote({
          ...req,
          onProgress: (p) => {
            req.onProgress?.(p);
            if (p.total) patch({ progress: { done: p.loaded, total: p.total } }, g);
          },
        });
        if (g !== gen.current) return false;
        saveRemote({ url: helper.git.url, ...(req.remember ? { token: req.token } : {}) }, req.token);
        const session = await helper.session();
        const fs = new fsMod.CachedFileSystem(helper.files);
        patch({ core, fs, helper, session, name: helper.git.info.repo, progress: null }, g);
        helper.listChanges().then((changes) => patch({ changes }, g), () => undefined);
        await load(fs, core, g);
        return true;
      } catch (e) {
        patch({ ...initial, status: 'error', error: errorText(e) }, g);
        return false;
      }
    },
    [load, patch],
  );

  const openDemo = useCallback(async () => {
    const g = ++gen.current;
    patch({ ...initial, status: 'connecting', mode: 'demo' });
    try {
      const [core, fsMod, demo] = await Promise.all([loadCore(), loadFs(), import('./demo')]);
      const { fs: mem, helper } = await demo.loadDemo();
      const fs = new fsMod.CachedFileSystem(mem);
      const [session, changes] = await Promise.all([helper.session(), helper.listChanges()]);
      patch({ core, fs, helper, session, changes, name: 'acme-content (demo)' }, g);
      await load(fs, core, g);
    } catch (e) {
      patch({ status: 'error', error: errorText(e) }, g);
    }
  }, [load, patch]);

  const close = useCallback(() => {
    gen.current++;
    forgetToken();
    patch({ ...initial });
  }, [patch]);

  const reloadAll = useCallback(async () => {
    const { fs, core } = ref.current;
    if (!fs || !core) return;
    const g = ++gen.current;
    await Promise.all([refreshSession(), load(fs, core, g)]);
  }, [load, refreshSession]);

  const refreshRepo = useCallback(async () => {
    const { fs, core } = ref.current;
    if (!fs || !core) return;
    const g = gen.current;
    const turn = ++checks.current;
    try {
      const repo = await core.readRepository(fs);
      patch({ repo, config: repo.config, metamodel: repo.metamodel, views: repo.views, status: 'ready' }, g);
      // What was edited shows first; the checks of every entry follow, once for edits made one after another.
      setTimeout(() => {
        if (turn === checks.current) patch({ findings: core.validateRepository(repo) }, g);
      }, 60);
    } catch (e) {
      patch({ error: errorText(e) }, g);
    }
  }, [patch]);

  const commit = useCallback(
    async (message: string, paths?: string[]) => {
      const { helper } = ref.current;
      if (!helper) return 'Saved to the working copy. Git is not available without the Studio helper ("foligraph studio").';
      const res = await helper.commit(paths ? { message, paths } : { message });
      void refreshSession();
      if (!res.commit) return 'Nothing to commit: the files are unchanged.';
      return `Committed ${res.commit.slice(0, 7)} "${message}"${res.pushed ? ' and pushed' : ' (not pushed)'}`;
    },
    [refreshSession],
  );

  // Connect on start: a helper token in the URL (or this tab's session), else the demo.
  useEffect(() => {
    const token = takeToken();
    if (token) void connectHelper(token);
    else if (DEMO_ENABLED) void openDemo();
    else patch({ status: 'idle' });
  }, [connectHelper, openDemo, patch]);

  const latest = useCallback(() => ({ ...ref.current, canEdit: editable(ref.current), currentChange: changeName(ref.current.session) }), []);

  const value = useMemo<Workspace>(() => {
    return {
      ...state,
      connectHelper,
      openFolder,
      openRemote,
      openDemo,
      close,
      reloadAll,
      refreshRepo,
      refreshSession,
      commit,
      canEdit: editable(state),
      readOnlyReason: onMain(state) ? `${state.session!.mainBranch} is read-only: start a Change to edit.` : null,
      currentChange: changeName(state.session),
      latest,
    };
  }, [state, connectHelper, openFolder, openRemote, openDemo, close, reloadAll, refreshRepo, refreshSession, commit, latest]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The Change summary of the current branch, if any. */
export function useCurrentChange(): ChangeSummary | null {
  const ws = useWorkspace();
  return useMemo(() => ws.changes?.find((c) => c.name === ws.currentChange) ?? null, [ws.changes, ws.currentChange]);
}
