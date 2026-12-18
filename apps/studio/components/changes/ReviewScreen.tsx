'use client';
/**
 * The Review Request of a Change (/changes/review/?name=<change>): submit it,
 * then its status in three fixed-size cards (Check Runs with their findings,
 * approvals, mergeability), the comments, and the actions: update from main,
 * merge (disabled with the reason), reopen. Errors from the git hosting are
 * shown verbatim (banner).
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ConfirmDialog } from '../Dialog';
import { Gate, SkeletonLines, useOpenWorkspace } from '../Gate';
import { useNotices } from '@/lib/notices';
import { changeHref, entryHref } from '@/lib/studio/address';
import { settling, useStudio } from '@/lib/studio/session';
import type { Check, ReviewRequest } from '@/lib/helper';
import { EmptyState, Icon } from '../Icon';

export function ReviewSkeleton({ name }: { name?: string | null }) {
  return (
    <main id="main" className="screen review-screen">
      <div className="screen-bar">
        <h1>Review Request{name ? `: ${name}` : ''}</h1>
      </div>
      <div className="cards">
        {['Checks', 'Approvals', 'Mergeability'].map((t) => (
          <section key={t} className="card status-card">
            <h2>{t}</h2>
            <SkeletonLines n={3} />
          </section>
        ))}
      </div>
      <div className="review-lower">
        <section className="card comments-card">
          <h2>Comments</h2>
        </section>
        <section className="card actions-card">
          <h2>Actions</h2>
        </section>
      </div>
    </main>
  );
}

export function ReviewScreen() {
  const params = useSearchParams();
  const name = params.get('name');
  return (
    <Gate skeleton={<ReviewSkeleton name={name} />}>
      <Review name={name ?? ''} />
    </Gate>
  );
}

const RUNNING = new Set<Check['status']>(['queued', 'in-progress']);

function checksState(checks: Check[]): { label: string; cls: string } {
  if (!checks.length) return { label: 'No checks', cls: 'neutral' };
  if (checks.some((c) => c.status === 'failure')) return { label: 'Red', cls: 'bad' };
  if (checks.some((c) => RUNNING.has(c.status))) return { label: 'Running', cls: 'running' };
  return { label: 'Green', cls: 'ok' };
}

function Review({ name }: { name: string }) {
  const ws = useOpenWorkspace();
  const router = useRouter();
  const { notify, fail } = useNotices();
  const [rr, setRr] = useState<ReviewRequest | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [title, setTitle] = useState(name.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()));
  // Until it is written, the description is what was edited, in the words of the edits.
  const { log } = useStudio();
  const [typed, setBody] = useState<string | null>(null);
  const body = typed ?? (ws.currentChange === name ? [...new Set(log)].map((m) => `- ${m}`).join('\n') : '');
  const helper = ws.helper;
  const isCurrent = ws.currentChange === name;
  const change = ws.changes?.find((c) => c.name === name);

  const load = useCallback(async () => {
    if (!helper || !name) return;
    try {
      setRr(await helper.review(name));
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
      setRr(null);
    }
  }, [helper, name]);

  useEffect(() => {
    void load();
  }, [load]);

  // Poll while checks run.
  useEffect(() => {
    if (!rr || rr.state !== 'open' || !rr.checks.some((c) => RUNNING.has(c.status))) return;
    const t = setInterval(() => void load(), 15000);
    return () => clearInterval(t);
  }, [rr, load]);

  if (!helper) {
    return (
      <main id="main" className="screen list-screen">
        <div className="screen-bar">
          <h1>Review Request</h1>
        </div>
        <div className="panel list-panel unavailable">
          <EmptyState icon="terminal" title="Review requests need the Studio helper">
            This working copy was opened without it. Run <code>foligraph studio</code> in the working copy.
          </EmptyState>
        </div>
      </main>
    );
  }

  if (!name) {
    return (
      <main id="main" className="screen list-screen">
        <div className="screen-bar">
          <h1>Review Request</h1>
        </div>
        <div className="panel list-panel unavailable">
          <EmptyState
            icon="send"
            title="No change picked"
            action={
              <Link className="btn primary small" href="/changes/">
                <Icon name="branch" size={14} />
                Go to Changes
              </Link>
            }
          >
            Open the review request of a change from the Changes list.
          </EmptyState>
        </div>
      </main>
    );
  }

  const act = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try {
      // The last edits are part of what is sent, merged or left.
      await settling.current();
      await fn();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(null);
    }
  };

  const submit = () =>
    act('submit', async () => {
      const res = await helper.submit(name, body.trim() ? { title: title.trim(), body } : { title: title.trim() });
      setRr(res);
      notify('success', `Sent for review: #${res.number}`);
      await ws.refreshSession();
    });

  const update = () =>
    act('update', async () => {
      const res = await helper.update(name);
      if (res.conflicts?.length) {
        notify('error', `Updating from ${ws.session?.mainBranch ?? 'main'} stopped on ${res.conflicts.length} conflict${res.conflicts.length === 1 ? '' : 's'}`);
        router.push(`/changes/conflicts/?name=${encodeURIComponent(name)}`);
        return;
      }
      notify('success', res.commit ? `Updated from ${ws.session?.mainBranch ?? 'main'} (${res.commit.slice(0, 7)})` : 'Already up to date');
      if (isCurrent) await ws.reloadAll();
      await load();
    });

  const merge = () =>
    act('merge', async () => {
      const res = await helper.merge(name);
      setRr(res);
      setMergeOpen(false);
      notify('success', `Merged #${res.number}: the Change is published`);
      await ws.reloadAll();
    });

  const reopen = () =>
    act('reopen', async () => {
      const res = await helper.reopen(name);
      setRr(res);
      notify('success', `Reopened #${res.number}`);
      await ws.refreshSession();
    });

  const fix = (entry: string) =>
    act('fix', async () => {
      if (!isCurrent && change?.local) {
        await helper.checkout(change.branch);
        await ws.reloadAll();
      }
      router.push(entryHref(entry));
    });

  if (rr === undefined) return <ReviewSkeleton name={name} />;

  if (rr === null) {
    return (
      <main id="main" className="screen review-screen">
        <div className="screen-bar">
          <div className="screen-heading">
            <span className="screen-crumbs">
              <Link href="/changes/">Changes</Link> / <span className="mono">{name}</span>
            </span>
            <h1>Send for review</h1>
          </div>
        </div>
        <section className="card submit-card">
          <div className="submit-head">
            <span className="submit-icon">
              <Icon name="send" size={20} />
            </span>
            <div>
              <h2>Ask for a review of “{name}”</h2>
              <p className="hint">Reviewers approve it; the Check Run validates every entry.</p>
            </div>
          </div>
          {loadError && <p className="error-text">{loadError}</p>}
          <p className="hint">
            Pushes <code>{change?.branch ?? `change/${name}`}</code> and opens a {ws.session?.hosting?.kind === 'gitlab' ? 'merge request' : 'pull request'} on{' '}
            {ws.session?.hosting ? `${ws.session.hosting.owner}/${ws.session.hosting.repo}` : 'the git hosting'}. The Check Run then validates the content, and the required
            reviewers are asked for approval.
          </p>
          {!ws.session?.hostingToken && (
            <p className="inline-warn">
              <Icon name="alert" size={15} /> No git hosting token found (gh / glab login or environment): sending will fail.
            </p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <label className="field">
              <span className="label">Title</span>
              <input value={title} onChange={(e) => setTitle(e.target.value)} required />
            </label>
            <label className="field">
              <span className="label">Description</span>
              <textarea rows={6} value={body} onChange={(e) => setBody(e.target.value)} />
            </label>
            <div className="form-actions">
              <Link className="btn link" href={changeHref(name)}>
                See what changed
              </Link>
              <Link className="btn" href="/changes/">
                Cancel
              </Link>
              <button type="submit" className="btn primary" disabled={!title.trim() || busy !== null}>
                <Icon name="send" size={15} />
                {busy === 'submit' ? 'Sending…' : 'Send for review'}
              </button>
            </div>
          </form>
        </section>
      </main>
    );
  }

  const cs = checksState(rr.checks);
  const approvals = rr.reviews.filter((r) => r.state === 'approved');
  const reasons: string[] = [];
  if (rr.state !== 'open') reasons.push(`The Review Request is ${rr.state}.`);
  if (rr.checks.some((c) => c.status === 'failure')) reasons.push('A Check Run failed.');
  else if (rr.checks.some((c) => RUNNING.has(c.status))) reasons.push('Checks are still running.');
  if (rr.missingApprovals.length) reasons.push(`Waiting for approval from ${rr.missingApprovals.join(', ')}.`);
  if (rr.mergeable === 'conflicts') reasons.push(`The Change conflicts with ${ws.session?.mainBranch ?? 'main'}.`);
  else if (rr.mergeable === 'blocked') reasons.push('The git hosting blocks the merge.');
  else if (rr.mergeable === 'unknown' && rr.state === 'open') reasons.push('Mergeability is being computed.');

  return (
    <main id="main" className="screen review-screen">
      <div className="screen-bar">
        <div className="screen-heading">
          <span className="screen-crumbs">
            <Link href="/changes/">Changes</Link> / <span className="mono">{name}</span>
          </span>
          <h1 title={rr.title}>
            <span className="rr-num">#{rr.number}</span> {rr.title}
          </h1>
        </div>
        <span className={`chip state-${rr.state === 'open' ? 'in-review' : rr.state}`}>{rr.state === 'open' ? 'Open' : rr.state === 'merged' ? 'Merged' : 'Closed'}</span>
        <div className="screen-actions">
          <Link className="btn" href={changeHref(name)}>
            See what changed
          </Link>
          <a href={rr.url} target="_blank" rel="noopener noreferrer" className="btn">
            {ws.session?.hosting?.kind === 'gitlab' ? 'GitLab' : 'GitHub'}
            <Icon name="external" size={14} />
          </a>
          <button type="button" className="btn icon" onClick={() => void load()} disabled={busy !== null} aria-label="Refresh" title="Refresh">
            <Icon name="refresh" />
          </button>
        </div>
      </div>

      <div className="cards">
        <section className="card status-card" aria-labelledby="checks-h">
          <h2 id="checks-h">
            Checks <span className={`chip ${cs.cls}`}>{cs.label}</span>
          </h2>
          <ul className="card-list">
            {rr.checks.length === 0 && <li className="hint">No Check Runs reported.</li>}
            {rr.checks.map((c) => (
              <li key={c.name} className="check">
                <div className="check-head">
                  <span className={`chip check-${c.status}`}>{c.status}</span>
                  <span className="check-name">{c.name}</span>
                  {c.url && (
                    <a href={c.url} target="_blank" rel="noopener noreferrer" className="small">
                      Details
                    </a>
                  )}
                </div>
                {c.findings && c.findings.length > 0 && (
                  <ul className="check-findings">
                    {c.findings.map((f, i) => (
                      <li key={i}>
                        <span className="mono">{[f.entry, f.field].filter(Boolean).join(' / ') || 'Repository'}</span>: {f.message}
                        {f.entry && (
                          <button type="button" className="btn link" onClick={() => void fix(f.entry!)} disabled={busy !== null}>
                            Fix
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </section>

        <section className="card status-card" aria-labelledby="approvals-h">
          <h2 id="approvals-h">
            Approvals{' '}
            <span className={`chip ${rr.missingApprovals.length ? 'running' : 'ok'}`}>
              {approvals.length} given{rr.missingApprovals.length ? `, ${rr.missingApprovals.length} awaited` : ''}
            </span>
          </h2>
          <ul className="card-list">
            {approvals.map((r) => (
              <li key={`a-${r.author}`}>
                <span className="chip ok">Approved</span> {r.author}
              </li>
            ))}
            {rr.reviews
              .filter((r) => r.state === 'changes-requested')
              .map((r) => (
                <li key={`c-${r.author}`}>
                  <span className="chip bad">Changes requested</span> {r.author}
                </li>
              ))}
            {rr.missingApprovals.map((m) => (
              <li key={`m-${m}`}>
                <span className="chip running">Awaited</span> {m}
              </li>
            ))}
            {!rr.reviews.length && !rr.missingApprovals.length && <li className="hint">No reviews yet.</li>}
          </ul>
        </section>

        <section className="card status-card" aria-labelledby="merge-h">
          <h2 id="merge-h">
            Mergeability{' '}
            <span className={`chip ${rr.mergeable === 'clean' ? 'ok' : rr.mergeable === 'conflicts' ? 'bad' : 'running'}`}>
              {rr.mergeable === 'clean' ? 'Mergeable' : rr.mergeable === 'conflicts' ? 'Conflicted' : rr.mergeable === 'blocked' ? 'Blocked' : 'Checking'}
            </span>
          </h2>
          {rr.mergeable === 'conflicts' ? (
            <>
              <p>Entries changed here were also changed on {ws.session?.mainBranch ?? 'main'}.</p>
              <Link className="btn primary small" href={`/changes/conflicts/?name=${encodeURIComponent(name)}`}>
                Resolve conflicts
              </Link>
            </>
          ) : rr.mergeable === 'clean' ? (
            <p>No conflicts with {ws.session?.mainBranch ?? 'main'}.</p>
          ) : (
            <p className="hint">The git hosting reports: {rr.mergeable}.</p>
          )}
        </section>
      </div>

      <div className="review-lower">
        <section className="card comments-card" aria-labelledby="comments-h">
          <h2 id="comments-h">Comments ({rr.comments.length})</h2>
          <ul className="comments">
            {rr.comments.length === 0 && <li className="hint">No comments.</li>}
            {rr.comments.map((c, i) => (
              <li key={i} className="comment">
                <div className="comment-head">
                  <strong>{c.author}</strong> <time dateTime={c.createdAt}>{new Date(c.createdAt).toLocaleString()}</time>
                  {c.path && <span className="mono hint"> on {c.path}</span>}
                </div>
                <p className="comment-body">{c.body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="card actions-card" aria-labelledby="actions-h">
          <h2 id="actions-h">Actions</h2>
          <div className="action-row">
            <button type="button" className="btn primary" disabled={reasons.length > 0 || busy !== null} aria-describedby="merge-reasons" onClick={() => setMergeOpen(true)}>
              <Icon name="merge" size={15} />
              Merge
            </button>
            <ul id="merge-reasons" className="reasons hint">
              {reasons.length ? reasons.map((r) => <li key={r}>{r}</li>) : <li>Ready to merge.</li>}
            </ul>
          </div>
          <div className="action-row">
            <button type="button" className="btn" disabled={rr.state !== 'open' || busy !== null} onClick={() => void update()}>
              {busy === 'update' ? 'Updating…' : `Update from ${ws.session?.mainBranch ?? 'main'}`}
            </button>
            <span className="hint">Merges the latest {ws.session?.mainBranch ?? 'main'} into this Change.</span>
          </div>
          {rr.state === 'closed' && (
            <div className="action-row">
              <button type="button" className="btn" disabled={busy !== null} onClick={() => void reopen()}>
                {busy === 'reopen' ? 'Reopening…' : 'Reopen'}
              </button>
              <span className="hint">{change && !change.local ? 'The branch was deleted: the git hosting will refuse.' : 'Reopens the Review Request.'}</span>
            </div>
          )}
          {!isCurrent && change?.local && rr.state === 'open' && (
            <div className="action-row">
              <button
                type="button"
                className="btn"
                disabled={busy !== null}
                onClick={() =>
                  void act('checkout', async () => {
                    await helper.checkout(change.branch);
                    await ws.reloadAll();
                    router.push('/');
                  })
                }
              >
                Edit this Change
              </button>
              <span className="hint">Switches the working copy to {change.branch}.</span>
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={mergeOpen}
        title={`Merge #${rr.number}?`}
        message={<p>The Change is merged into {ws.session?.mainBranch ?? 'main'} and published; its branch is deleted.</p>}
        confirmLabel="Merge and publish"
        busy={busy === 'merge'}
        onConfirm={() => void merge()}
        onClose={() => setMergeOpen(false)}
      />
    </main>
  );
}
