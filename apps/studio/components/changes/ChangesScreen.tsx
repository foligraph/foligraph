'use client';
/**
 * Changes: the branches change/* with their state and Review Request; switch
 * to one (or to main, read-only), discard (confirm), reopen a closed one
 * whose branch still exists. One is started in the frame around it.
 */
import { EmptyState, Icon } from '../Icon';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ConfirmDialog } from '../Dialog';
import { StartChangeDialog } from '../StartChangeDialog';
import { Gate, SkeletonLines, useOpenWorkspace } from '../Gate';
import { useNotices } from '@/lib/notices';
import { changeHref } from '@/lib/studio/address';
import { settling } from '@/lib/studio/session';
import type { ChangeSummary } from '@/lib/helper';

const STATE: Record<ChangeSummary['state'], string> = { draft: 'Draft', 'in-review': 'In Review', closed: 'Closed', merged: 'Merged' };

export function ChangesSkeleton() {
  return (
    <main id="main" className="screen list-screen">
      <div className="screen-bar">
        <h1>Changes</h1>
      </div>
      <div className="panel list-panel">
        <SkeletonLines n={6} className="rows-sk" />
      </div>
    </main>
  );
}

export function ChangesScreen() {
  return (
    <Gate skeleton={<ChangesSkeleton />}>
      <Changes />
    </Gate>
  );
}

function Changes() {
  const ws = useOpenWorkspace();
  const router = useRouter();
  const { notify, fail } = useNotices();
  const [discard, setDiscard] = useState<ChangeSummary | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [start, setStart] = useState(false);

  const { refreshSession } = ws;
  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  if (!ws.helper) {
    return (
      <main id="main" className="screen list-screen">
        <div className="screen-bar">
          <h1>Changes</h1>
        </div>
        <div className="panel list-panel unavailable">
          <EmptyState icon="terminal" title="Changes need the Studio helper">
            This working copy was opened without it. Run <code>foligraph studio</code> in the working copy to edit on a change branch, submit it for review and
            merge it.
          </EmptyState>
        </div>
      </main>
    );
  }

  const run = async (key: string, fn: () => Promise<unknown>, done?: string) => {
    setBusy(key);
    try {
      await settling.current();
      await fn();
      if (done) notify('success', done);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const checkout = (branch: string, then?: string) =>
    run(
      `checkout:${branch}`,
      async () => {
        await ws.helper!.checkout(branch);
        await ws.reloadAll();
        if (then) router.push(then);
      },
      `Switched to ${branch}`,
    );

  const session = ws.session;
  const changes = ws.changes;

  return (
    <main id="main" className="screen list-screen">
      <div className="screen-bar">
        <div className="screen-heading">
          <h1>Changes</h1>
          <span className="hint">
            Each change is a branch <code>{session?.branchPrefix ?? 'change/'}&lt;name&gt;</code> from {session?.mainBranch ?? 'main'}; {session?.mainBranch ?? 'main'} itself is read-only.
          </span>
        </div>
        <div className="screen-actions">
          <button type="button" className="btn icon" onClick={() => void ws.refreshSession()} aria-label="Refresh" title="Refresh">
            <Icon name="refresh" />
          </button>
        </div>
      </div>
      <div className="panel list-panel">
        <table className="table changes-table">
          <caption className="sr-only">Changes of the working copy</caption>
          {/* Widths set before the list arrives, so that nothing moves when it does. */}
          <colgroup>
            <col />
            <col className="col-state" />
            <col className="col-commits" />
            <col className="col-review" />
            <col className="col-actions" />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">Change</th>
              <th scope="col">State</th>
              <th scope="col">Commits</th>
              <th scope="col">Review Request</th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className={session?.branch === session?.mainBranch ? 'current' : ''}>
              <th scope="row">
                <span className="change-name">
                  <Icon name="branch" size={15} />
                  <span className="mono">{session?.mainBranch ?? 'main'}</span>
                  {session?.branch === session?.mainBranch && <span className="chip here">checked out</span>}
                </span>
              </th>
              <td>
                <span className="chip state-main">Published</span>
              </td>
              <td>—</td>
              <td className="hint">Read-only</td>
              <td className="row-actions">
                <button
                  type="button"
                  className="btn small"
                  disabled={!session || session.branch === session.mainBranch || busy !== null}
                  onClick={() => session && void checkout(session.mainBranch)}
                >
                  Switch
                </button>
              </td>
            </tr>
            {changes === null
              ? Array.from({ length: 4 }, (_, i) => (
                  <tr key={i} aria-hidden="true">
                    <td colSpan={5}>
                      <div className="sk-line" />
                    </td>
                  </tr>
                ))
              : changes.map((c) => {
                  const current = session?.branch === c.branch;
                  const discarded = c.state === 'closed' && !c.local;
                  return (
                    <tr key={c.name} className={current ? 'current' : ''}>
                      <th scope="row">
                        <span className="change-name">
                          <Icon name="branch" size={15} />
                          <span className="mono">{c.name}</span>
                          {current && <span className="chip here">checked out</span>}
                        </span>
                      </th>
                      <td>
                        <span className={`chip state-${c.state}`}>{STATE[c.state]}</span>
                        {discarded && <span className="hint small block">Discarded: the branch is gone, it cannot be reopened.</span>}
                      </td>
                      <td className="num">{c.local ? `${c.ahead} ahead` : '—'}</td>
                      <td>
                        {c.reviewRequest ? (
                          <a className="ext-link" href={c.reviewRequest.url} target="_blank" rel="noopener noreferrer">
                            #{c.reviewRequest.number} · {c.reviewRequest.state}
                            <Icon name="external" size={13} />
                          </a>
                        ) : (
                          <span className="hint">Not submitted</span>
                        )}
                      </td>
                      <td className="row-actions">
                        {!discarded && (
                          <Link className="btn small" href={changeHref(c.name)}>
                            What changed
                          </Link>
                        )}
                        {c.local && (
                          <button
                            type="button"
                            className="btn small"
                            disabled={busy !== null}
                            onClick={() => (current ? router.push('/') : void checkout(c.branch, '/'))}
                          >
                            Open
                          </button>
                        )}
                        {/* The review of the one checked out is the button in the title bar. */}
                        {(current ? c.state === 'merged' : c.reviewRequest || (c.local && c.state === 'draft')) && (
                          <Link className="btn small" href={`/changes/review/?name=${encodeURIComponent(c.name)}`}>
                            {c.reviewRequest ? 'Review' : 'Send for review'}
                          </Link>
                        )}
                        {c.state === 'closed' && c.reviewRequest && (
                          <button
                            type="button"
                            className="btn small"
                            disabled={busy !== null}
                            onClick={() =>
                              void run(`reopen:${c.name}`, async () => {
                                await ws.helper!.reopen(c.name);
                                await ws.refreshSession();
                              }, `Reopened ${c.name}`)
                            }
                          >
                            Reopen
                          </button>
                        )}
                        {(c.state === 'draft' || c.state === 'in-review') && (
                          <button type="button" className="btn small danger-outline" disabled={busy !== null} onClick={() => setDiscard(c)}>
                            Discard
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
          </tbody>
        </table>
        {changes?.length === 0 && (
          <EmptyState
            compact
            icon="branch"
            title="No changes yet"
            action={
              <button type="button" className="btn primary" onClick={() => setStart(true)}>
                Start a change
              </button>
            }
          >
            Start one to edit content on its own branch.
          </EmptyState>
        )}
        <StartChangeDialog open={start} onClose={() => setStart(false)} />
      </div>

      <ConfirmDialog
        open={discard !== null}
        title={`Discard the Change "${discard?.name ?? ''}"?`}
        message={
          <>
            <p>
              The branch <code>{discard?.branch}</code> and its preview will be deleted
              {discard?.reviewRequest ? ` and Review Request #${discard.reviewRequest.number} closed` : ''}.
            </p>
            <p>A discarded Change cannot be reopened.</p>
          </>
        }
        confirmLabel="Discard change"
        danger
        busy={busy === `discard:${discard?.name}`}
        onConfirm={() => {
          const c = discard;
          if (!c) return;
          void run(
            `discard:${c.name}`,
            async () => {
              await ws.helper!.discard(c.name);
              setDiscard(null);
              if (ws.session?.branch === c.branch) await ws.reloadAll();
              else await ws.refreshSession();
            },
            `Discarded ${c.name}`,
          );
        }}
        onClose={() => setDiscard(null)}
      />
    </main>
  );
}
