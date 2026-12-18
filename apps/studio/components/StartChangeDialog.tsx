'use client';
import { useState } from 'react';
import { Dialog } from './Dialog';
import { useWorkspace } from '@/lib/workspace';
import { useNotices } from '@/lib/notices';
import { settling } from '@/lib/studio/session';

const NAME = /^[a-z0-9][a-z0-9-]*$/;

/** Start a Change: a branch change/<name> from main, checked out. */
export function StartChangeDialog({ open, onClose, onStarted }: { open: boolean; onClose: () => void; onStarted?: (name: string) => void }) {
  const ws = useWorkspace();
  const { notify, fail } = useNotices();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const valid = NAME.test(name);
  const prefix = ws.session?.branchPrefix ?? 'change/';

  const start = async () => {
    if (!ws.helper || !valid) return;
    setBusy(true);
    try {
      await settling.current();
      await ws.helper.startChange({ name });
      notify('success', `Started the Change "${name}" on ${prefix}${name}`);
      setName('');
      onClose();
      onStarted?.(name);
      await ws.reloadAll();
    } catch (e) {
      fail(e, 'Could not start the Change');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      title="Start a Change"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="start-change" className="btn primary" disabled={!valid || busy || !ws.helper}>
            {busy ? 'Starting…' : 'Start change'}
          </button>
        </>
      }
    >
      <form
        id="start-change"
        onSubmit={(e) => {
          e.preventDefault();
          void start();
        }}
      >
        <label className="field">
          <span className="label">Name</span>
          <input
            value={name}
            onChange={(e) => setName(e.target.value.toLowerCase())}
            placeholder="spring-campaign"
            aria-describedby="start-change-hint"
            autoComplete="off"
            required
          />
        </label>
        <p id="start-change-hint" className="hint">
          Creates the branch <code>{prefix}{name || '<name>'}</code> from {ws.session?.mainBranch ?? 'main'}. Lower-case letters, digits and dashes.
        </p>
        {!ws.helper && <p className="hint warn">Changes need the Studio helper: open the Studio with <code>foligraph studio</code>.</p>}
      </form>
    </Dialog>
  );
}
