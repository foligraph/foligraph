'use client';
/**
 * Home. With no working copy open: open one (the Studio helper connects by
 * itself when the URL carries its token; else the editor picks a local clone
 * with the File System Access API, reopens the last one, opens a GitHub or
 * GitLab repository through its API with a token, or opens the demo). With one open:
 * the workspace.
 */
import { useEffect, useState } from 'react';
import { useWorkspace } from '@/lib/workspace';
import { canPickFolder, forgetRemote, grantAccess, loadRecent, loadRemotes, pickFolder, type RecentRemote } from '@/lib/recent';
import { DEMO_ENABLED } from '@/lib/env';
import { Icon } from '@/components/Icon';
import { Leaf } from '@/components/Frame';
import { Studio, StudioSkeleton } from '@/components/studio/Studio';

export default function Home() {
  const ws = useWorkspace();
  const isOpen = ws.status === 'loading' || ws.status === 'ready';
  if (!isOpen) return <OpenWorkingCopy />;
  return ws.repo ? <Studio /> : <StudioSkeleton />;
}

function OpenWorkingCopy() {
  const ws = useWorkspace();
  const [recent, setRecent] = useState<FileSystemDirectoryHandle | null>(null);
  const [supported, setSupported] = useState(true);
  const [pickError, setPickError] = useState<string | null>(null);

  useEffect(() => {
    setSupported(canPickFolder());
    void loadRecent().then(setRecent);
  }, []);

  const open = async (handle: FileSystemDirectoryHandle) => {
    setPickError(null);
    await ws.openFolder(handle);
  };

  const pick = async () => {
    try {
      await open(await pickFolder());
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setPickError((e as Error).message);
    }
  };

  const reopen = async () => {
    if (!recent) return;
    try {
      if (await grantAccess(recent)) await open(recent);
      else setPickError(`Access to "${recent.name}" was not granted.`);
    } catch (e) {
      setPickError((e as Error).message);
    }
  };

  const busy = ws.status === 'connecting' || ws.status === 'starting';
  const error = pickError ?? (ws.status === 'error' ? (ws.error?.text ?? null) : null);
  const errorDetail = !pickError && ws.status === 'error' ? ws.error?.detail : undefined;

  return (
    <main id="main" className="screen center-screen">
      <div className="open-wrap">
        <div className="open-hero">
          <span className="hero-mark" aria-hidden="true">
            <Leaf />
          </span>
          <h1>Open a working copy</h1>
          <p className="hint">
            The Studio edits the files of your content repository: a local clone, or the repository on GitHub or GitLab. There is no Foligraph account: git and the git hosting use your own credentials.
          </p>
        </div>

        <div className="card open-card">
          <div className="open-status" aria-live="polite">
            {busy ? (
              <p className="status-line">
                <span className="spinner" aria-hidden="true" />
                {ws.status === 'connecting'
                  ? ws.mode === 'helper'
                    ? 'Connecting to the Studio helper…'
                    : ws.mode === 'git'
                      ? ws.progress
                        ? `Downloading ${ws.name}… ${Math.round((100 * ws.progress.done) / Math.max(1, ws.progress.total))}%`
                        : `Opening ${ws.name}…`
                      : 'Opening the working copy…'
                  : 'Starting…'}
              </p>
            ) : error ? (
              <p className="open-error" role="alert">
                <Icon name="alert" size={16} />
                <span>
                  {error}
                  {errorDetail && <span className="mono"> {errorDetail}</span>}
                </span>
              </p>
            ) : (
              <p className="status-line hint">
                <span className="dot" /> No working copy is open.
              </p>
            )}
          </div>

          <div className="open-options">
            <button type="button" className="open-option primary" onClick={() => void pick()} disabled={!supported || busy}>
              <Icon name="folder" size={20} />
              <span className="oo-text">
                <span className="oo-title">Pick a folder…</span>
                <span className="oo-sub">A local clone, edited in place</span>
              </span>
              <Icon name="arrowRight" className="oo-go" />
            </button>
            <button
              type="button"
              className="open-option"
              onClick={() => void reopen()}
              disabled={!recent || !supported || busy}
              title={recent ? `Reopen ${recent.name}` : 'No recent working copy'}
            >
              <Icon name="refresh" size={20} />
              <span className="oo-text">
                <span className="oo-title">{recent ? `Reopen ${recent.name}` : 'Reopen recent'}</span>
                <span className="oo-sub">{recent ? 'The last folder you opened' : 'Nothing opened yet'}</span>
              </span>
              <Icon name="arrowRight" className="oo-go" />
            </button>
            <OpenRemote busy={busy} />
            {DEMO_ENABLED && (
              <button type="button" className="open-option" onClick={() => void ws.openDemo()} disabled={busy}>
                <Icon name="sparkle" size={20} />
                <span className="oo-text">
                  <span className="oo-title">Open the demo</span>
                  <span className="oo-sub">A sample site, kept in this browser</span>
                </span>
                <Icon name="arrowRight" className="oo-go" />
              </button>
            )}
          </div>
        </div>

        <div className="open-note">
          <span className="note-icon">
            <Icon name="terminal" size={18} />
          </span>
          <div>
            <h2>
              With git: run <code>foligraph studio</code>
            </h2>
            <p className="hint">
              In a terminal inside your clone, <code>foligraph studio</code> starts the local Studio helper and opens this page with its token. A folder picked here is edited
              directly: saving writes the files, but committing, review and uploads are unavailable. Without a terminal, open the repository from GitHub or GitLab: the
              Studio works through their API with your token, and changes are committed there.
            </p>
            {!supported && (
              <p className="inline-warn">
                <Icon name="alert" size={15} /> This browser cannot open local folders (no File System Access API). Use <code>foligraph studio</code>.
              </p>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

/** Open a GitHub or GitLab repository through its API (its files kept in this browser), or reopen one opened before. */
function OpenRemote({ busy }: { busy: boolean }) {
  const ws = useWorkspace();
  const [remotes, setRemotes] = useState<RecentRemote[]>([]);
  const [form, setForm] = useState(false);
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [remember, setRemember] = useState(false);

  useEffect(() => setRemotes(loadRemotes()), []);

  const edit = (r?: RecentRemote) => {
    setUrl(r ? r.url.replace(/^https:\/\//, '') : '');
    setToken(r?.token ?? '');
    setRemember(!!r?.token && loadRemotes().some((x) => x.url === r.url && x.token));
    setForm(true);
  };

  const open = (r: { url: string; token: string; remember: boolean }) => ws.openRemote({ url: r.url, token: r.token.trim(), remember: r.remember });

  const forget = async (r: RecentRemote) => {
    if (!window.confirm(`Delete the files of ${label(r.url)} from this browser? Edits not committed are lost.`)) return;
    const gitweb = await import('@/lib/gitweb');
    await gitweb.forgetFiles(r.url).catch(() => undefined);
    forgetRemote(r.url);
    setRemotes(loadRemotes());
  };

  return (
    <>
      {remotes.slice(0, 3).map((r) => (
        <div key={r.url} className="open-remote-row">
          <button
            type="button"
            className="open-option"
            disabled={busy}
            onClick={() => (r.token ? void open({ url: r.url, token: r.token, remember: false }) : edit(r))}
          >
            <Icon name="branch" size={20} />
            <span className="oo-text">
              <span className="oo-title">Open {label(r.url)}</span>
              <span className="oo-sub">{r.token ? 'Kept in this browser' : 'Kept in this browser: enter your token'}</span>
            </span>
            <Icon name="arrowRight" className="oo-go" />
          </button>
          <button type="button" className="btn ghost small" title={`Delete the files of ${label(r.url)} from this browser`} onClick={() => void forget(r)} disabled={busy}>
            <Icon name="trash" label="Delete from this browser" />
          </button>
        </div>
      ))}
      {!form ? (
        <button type="button" className="open-option" onClick={() => edit()} disabled={busy}>
          <Icon name="link" size={20} />
          <span className="oo-text">
            <span className="oo-title">Open from GitHub or GitLab…</span>
            <span className="oo-sub">With your token: nothing to install</span>
          </span>
          <Icon name="arrowRight" className="oo-go" />
        </button>
      ) : (
        <form
          className="open-remote"
          onSubmit={(e) => {
            e.preventDefault();
            void open({ url, token, remember });
          }}
        >
          <label className="field">
            <span className="label">Repository</span>
            <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="github.com/acme/content" required autoFocus spellCheck={false} />
          </label>
          <label className="field">
            <span className="label">Access token</span>
            <input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_… or glpat-…" autoComplete="off" spellCheck={false} required />
            <span className="hint small">
              GitHub: a fine-grained token with Contents and Pull requests (read and write). GitLab: a token with <code>api</code>. It is sent only to GitHub or GitLab.
            </span>
          </label>
          <label className="check-label small">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} /> Remember the token on this device
          </label>
          <div className="open-remote-actions">
            <button type="button" className="btn" onClick={() => setForm(false)} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn primary" disabled={busy || !url.trim() || !token.trim()}>
              Open
            </button>
          </div>
        </form>
      )}
    </>
  );
}

function label(url: string): string {
  return url.replace(/^https:\/\/[^/]+\//, '').replace(/\.git$/, '');
}
