'use client';
/**
 * Resolve conflicts (/changes/conflicts/?name=<change>): for each conflicting
 * entry and field, the value on this Change and the value on main side by
 * side; keep one, or edit a merged value; commit the resolution on the
 * Change's branch and return to the Review Request.
 */
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Gate, SkeletonLines, useOpenWorkspace } from '../Gate';
import { useNotices } from '@/lib/notices';
import type { Conflict } from '@/lib/helper';
import { EmptyState, Icon } from '../Icon';

type Pick = { choice: 'ours' | 'theirs' | 'edit'; text: string };

const show = (v: unknown) => (typeof v === 'string' ? v : v === undefined ? '(absent)' : JSON.stringify(v, null, 2));
const key = (c: Conflict) => `${c.file}#${c.field}`;

export function ConflictsSkeleton() {
  return (
    <main id="main" className="screen list-screen">
      <div className="screen-bar">
        <h1>Resolve conflicts</h1>
      </div>
      <div className="panel list-panel">
        <SkeletonLines n={6} />
      </div>
    </main>
  );
}

export function ConflictsScreen() {
  const params = useSearchParams();
  return (
    <Gate skeleton={<ConflictsSkeleton />}>
      <Conflicts name={params.get('name') ?? ''} />
    </Gate>
  );
}

function Conflicts({ name }: { name: string }) {
  const ws = useOpenWorkspace();
  const router = useRouter();
  const { notify, fail } = useNotices();
  const [conflicts, setConflicts] = useState<Conflict[] | null>(null);
  const [picks, setPicks] = useState<Record<string, Pick>>({});
  const [busy, setBusy] = useState(false);
  const main = ws.session?.mainBranch ?? 'main';
  const helper = ws.helper;

  useEffect(() => {
    if (!helper || !name) return;
    helper.conflicts(name).then(setConflicts, (e) => {
      fail(e, 'Could not read the conflicts');
      setConflicts([]);
    });
  }, [helper, name, fail]);

  if (!helper) {
    return (
      <main id="main" className="screen list-screen">
        <div className="screen-bar">
          <h1>Resolve conflicts</h1>
        </div>
        <div className="panel list-panel unavailable">
          <EmptyState icon="terminal" title="Resolving conflicts needs the Studio helper">
            Run <code>foligraph studio</code> in the working copy.
          </EmptyState>
        </div>
      </main>
    );
  }

  if (!name) {
    return (
      <main id="main" className="screen list-screen">
        <div className="screen-bar">
          <h1>Resolve conflicts</h1>
        </div>
        <div className="panel list-panel unavailable">
          <EmptyState
            icon="merge"
            title="No change picked"
            action={
              <Link className="btn primary small" href="/changes/">
                <Icon name="branch" size={14} />
                Go to Changes
              </Link>
            }
          >
            Conflicts are resolved from the review request of a change that no longer merges cleanly.
          </EmptyState>
        </div>
      </main>
    );
  }

  const valueOf = (c: Conflict, p: Pick | undefined): { ok: true; value: unknown } | { ok: false; error: string } => {
    if (!p) return { ok: false, error: 'Pick a value' };
    if (p.choice === 'ours') return { ok: true, value: c.ours };
    if (p.choice === 'theirs') return { ok: true, value: c.theirs };
    const asString = c.field === 'body' || typeof c.ours === 'string' || typeof c.theirs === 'string';
    if (asString) return { ok: true, value: p.text };
    try {
      return { ok: true, value: JSON.parse(p.text) as unknown };
    } catch {
      return { ok: false, error: 'Not valid JSON' };
    }
  };

  const results = (conflicts ?? []).map((c) => ({ c, r: valueOf(c, picks[key(c)]) }));
  const ready = conflicts !== null && conflicts.length > 0 && results.every((x) => x.r.ok);

  const commit = async () => {
    setBusy(true);
    try {
      const res = await helper.resolve(name, {
        resolutions: results.map(({ c, r }) => ({ file: c.file, field: c.field, value: r.ok ? r.value : null })),
      });
      if (res.conflicts?.length) {
        setConflicts(res.conflicts);
        setPicks({});
        notify('error', `${res.conflicts.length} conflict${res.conflicts.length === 1 ? '' : 's'} remain`);
        return;
      }
      notify('success', res.commit ? `Resolution committed (${res.commit.slice(0, 7)})${res.pushed ? ' and pushed' : ''}` : 'Resolution committed');
      await ws.reloadAll();
      router.push(`/changes/review/?name=${encodeURIComponent(name)}`);
    } catch (e) {
      fail(e, 'Committing the resolution failed');
    } finally {
      setBusy(false);
    }
  };

  const setPick = (c: Conflict, p: Pick) => setPicks((all) => ({ ...all, [key(c)]: p }));

  return (
    <main id="main" className="screen list-screen">
      <div className="screen-bar">
        <div className="screen-heading">
          <span className="screen-crumbs">
            <Link href="/changes/">Changes</Link> / <Link href={`/changes/review/?name=${encodeURIComponent(name)}`} className="mono">{name}</Link>
          </span>
          <h1>Resolve conflicts</h1>
        </div>
        <span className="hint">
          Changed both here and on {main}: keep one value or write a merged one.
        </span>
        <div className="screen-actions">
          <Link className="btn" href={`/changes/review/?name=${encodeURIComponent(name)}`}>
            Back to review
          </Link>
          <button type="button" className="btn primary" disabled={!ready || busy} onClick={() => void commit()}>
            <Icon name="check" size={15} />
            {busy ? 'Committing…' : 'Commit resolution'}
          </button>
        </div>
      </div>
      <div className="panel list-panel">
        {conflicts === null ? (
          <SkeletonLines n={6} />
        ) : conflicts.length === 0 ? (
          <EmptyState icon="checkCircle" title="No conflicts">
            The change merges cleanly with {main}.
          </EmptyState>
        ) : (
          <ol className="conflicts">
            {results.map(({ c, r }) => {
              const k = key(c);
              const p = picks[k];
              const group = `pick-${k.replace(/[^a-zA-Z0-9]/g, '-')}`;
              return (
                <li key={k} className="conflict">
                  <h2 className="conflict-title">
                    <span className="mono">{c.entry || c.file}</span>
                    {c.field && <span> / {c.field === 'body' ? 'body (index.md)' : c.field.startsWith('relations.') ? `relation ${c.field.slice(10)}` : c.field}</span>}
                  </h2>
                  <fieldset className="conflict-grid">
                    <legend className="sr-only">Value to keep for {c.entry} / {c.field}</legend>
                    <label className={`conflict-side${p?.choice === 'ours' ? ' chosen' : ''}`}>
                      <span className="side-head">
                        <input type="radio" name={group} checked={p?.choice === 'ours'} onChange={() => setPick(c, { choice: 'ours', text: show(c.ours) })} />
                        Keep this Change&apos;s value
                      </span>
                      <pre className="value">{show(c.ours)}</pre>
                    </label>
                    <label className={`conflict-side${p?.choice === 'theirs' ? ' chosen' : ''}`}>
                      <span className="side-head">
                        <input type="radio" name={group} checked={p?.choice === 'theirs'} onChange={() => setPick(c, { choice: 'theirs', text: show(c.theirs) })} />
                        Keep {main}&apos;s value
                      </span>
                      <pre className="value">{show(c.theirs)}</pre>
                    </label>
                  </fieldset>
                  <div className="conflict-edit">
                    <label className="check-label">
                      <input
                        type="radio"
                        name={group}
                        checked={p?.choice === 'edit'}
                        onChange={() => setPick(c, { choice: 'edit', text: p?.text ?? show(c.ours) })}
                      />
                      Write a merged value
                    </label>
                    {p?.choice === 'edit' && (
                      <textarea
                        className="mono"
                        rows={4}
                        aria-label={`Merged value of ${c.entry} / ${c.field}`}
                        value={p.text}
                        onChange={(e) => setPick(c, { choice: 'edit', text: e.target.value })}
                      />
                    )}
                    <span className="field-msg">{p && !r.ok ? r.error : ''}</span>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>
    </main>
  );
}
