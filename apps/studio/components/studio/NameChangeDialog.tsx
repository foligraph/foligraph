'use client';
/** The first edit of the published version: name the change it starts, and the edit is made there. */
import { useEffect, useState } from 'react';
import { useNotices } from '@/lib/notices';
import { useWorkspace } from '@/lib/workspace';
import { slugOf } from '@/lib/studio/create';
import { Dialog } from '../Dialog';

export function NameChangeDialog({ edit, onAnswer }: { edit: string | null; onAnswer: (started: boolean) => void }) {
  const ws = useWorkspace();
  const { fail } = useNotices();
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (edit) setWords('');
  }, [edit]);
  const name = slugOf(words);
  const taken = ws.changes?.some((c) => c.name === name && c.local);
  const other = ws.helper ? null : 'Edits need the Studio helper: open the Studio with "foligraph studio".';

  const start = async () => {
    if (!ws.helper || !name || taken) return;
    setBusy(true);
    try {
      await ws.helper.startChange({ name });
      await ws.reloadAll();
      onAnswer(true);
    } catch (e) {
      fail(e, 'The change could not be started');
      onAnswer(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={edit !== null}
      title="What are you working on?"
      onClose={() => !busy && onAnswer(false)}
      footer={
        <>
          <button type="button" className="btn" onClick={() => onAnswer(false)} disabled={busy}>
            Cancel
          </button>
          <button type="submit" form="name-change" className="btn primary" disabled={!name || taken || busy || !!other}>
            {busy ? 'Starting…' : 'Start and make the edit'}
          </button>
        </>
      }
    >
      <form
        id="name-change"
        onSubmit={(e) => {
          e.preventDefault();
          void start();
        }}
      >
        <p>You are looking at the published version. Give your change a name; everything you edit is kept in it until it is reviewed and published.</p>
        <label className="field">
          <span className="sr-only">Name of the change</span>
          <input value={words} onChange={(e) => setWords(e.target.value)} placeholder="Spring lobby" autoComplete="off" data-autofocus required />
        </label>
        <p className={`hint${taken || other ? ' warn' : ''}`}>{other ?? (taken ? `There is already a change "${name}".` : edit ? `Your first edit: ${edit}` : '')}</p>
      </form>
    </Dialog>
  );
}
