'use client';
/**
 * Asked when an edit of the model leaves entries that no longer match it:
 * what becomes of their values. They are changed in the same edit, so both
 * are undone together.
 */
import { useEffect, useState } from 'react';
import { fieldsOf, type FieldValue, type Metamodel, type MigrationOp, type MigrationProposal } from '@foligraph/core';
import { Dialog } from '../Dialog';

export type Choice = { op: MigrationOp } | { decline: true };

function describeChange(p: MigrationProposal): string {
  const c = p.change;
  switch (c.kind) {
    case 'field-removed':
      return `"${c.field}" of ${c.type} is gone`;
    case 'field-required':
      return `"${c.field}" of ${c.type} is now required`;
    case 'field-type-changed':
      return `"${c.field}" of ${c.type} was ${c.from} and is now ${c.to}`;
    case 'type-removed':
      return `The type ${c.type} is gone`;
    case 'relation-removed':
      return `The link "${c.relation}" is gone`;
  }
}

function describeOp(op: MigrationOp): string {
  switch (op.kind) {
    case 'rename':
      return `Keep the values, under "${op.to}"`;
    case 'default':
      return `Give them all this value`;
    case 'remove':
      return `Delete their values of "${op.field}"`;
    case 'rename-relation':
      return `Keep the links, as "${op.to}"`;
    case 'remove-relation':
      return `Delete their "${op.relation}" links`;
  }
}

function parseValue(text: string, type: string | undefined): FieldValue {
  if (type === 'number') return Number(text);
  if (type === 'boolean') return text.trim() === 'true';
  if (type === 'json') {
    try {
      return JSON.parse(text) as FieldValue;
    } catch {
      return text;
    }
  }
  return text;
}

const SHOW = 200;

export function MigrationDialog({
  proposals,
  after,
  onApply,
  onClose,
}: {
  proposals: MigrationProposal[] | null;
  after: Metamodel;
  onApply: (choices: Choice[]) => void;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<(number | 'decline')[]>([]);
  const [defaults, setDefaults] = useState<string[]>([]);

  useEffect(() => {
    if (!proposals) return;
    setPicked(proposals.map((p) => (p.options.length ? 0 : 'decline')));
    setDefaults(
      proposals.map((p) => {
        const d = p.options.find((o) => o.kind === 'default');
        return d && d.kind === 'default' ? (typeof d.value === 'string' ? d.value : JSON.stringify(d.value)) : '';
      }),
    );
  }, [proposals]);

  const total = proposals?.reduce((n, p) => n + p.affected.length, 0) ?? 0;
  const declined = picked.some((p) => p === 'decline');

  const apply = () => {
    if (!proposals) return;
    onApply(
      proposals.map((p, i): Choice => {
        const pick = picked[i];
        if (pick === undefined || pick === 'decline') return { decline: true };
        const op = p.options[pick]!;
        if (op.kind === 'default') {
          const ft = fieldsOf(after, op.type).find((f) => f.name === op.field)?.type;
          return { op: { ...op, value: parseValue(defaults[i] ?? '', ft) } };
        }
        return { op };
      }),
    );
  };

  return (
    <Dialog
      open={proposals !== null}
      title="Some entries have to change too"
      onClose={onClose}
      className="wide"
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn primary" onClick={apply}>
            {declined ? 'Change the model and leave these entries' : 'Change the model and the entries'}
          </button>
        </>
      }
    >
      <p>
        {total === 1 ? 'One entry does' : `${total} entries do`} not match the model any more. Say what becomes of {total === 1 ? 'it' : 'them'}.
      </p>
      <ol className="proposals">
        {proposals?.map((p, i) => {
          const name = `mig-${i}`;
          return (
            <li key={i} className="proposal">
              <h3>{describeChange(p)}</h3>
              <details className="affected">
                <summary>
                  {p.affected.length} entr{p.affected.length === 1 ? 'y' : 'ies'}
                </summary>
                <ul className="affected-list mono">
                  {p.affected.slice(0, SHOW).map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                  {p.affected.length > SHOW && <li className="hint">…and {p.affected.length - SHOW} more</li>}
                </ul>
              </details>
              <fieldset className="options">
                <legend className="sr-only">What becomes of it: {describeChange(p)}</legend>
                {p.options.map((op, j) => (
                  <div key={j} className="option">
                    <label className="check-label">
                      <input type="radio" name={name} checked={picked[i] === j} onChange={() => setPicked((x) => x.map((v, k) => (k === i ? j : v)))} />
                      {describeOp(op)}
                    </label>
                    {op.kind === 'default' && (
                      <input
                        className="default-input"
                        aria-label={`Default value of ${op.field}`}
                        value={defaults[i] ?? ''}
                        disabled={picked[i] !== j}
                        onChange={(e) => setDefaults((d) => d.map((v, k) => (k === i ? e.target.value : v)))}
                      />
                    )}
                  </div>
                ))}
                <div className="option">
                  <label className="check-label">
                    <input type="radio" name={name} checked={picked[i] === 'decline'} onChange={() => setPicked((x) => x.map((v, k) => (k === i ? 'decline' : v)))} />
                    Leave them as they are
                  </label>
                  {picked[i] === 'decline' && <span className="hint warn small">The checks fail until these entries match the model, so it cannot be published before.</span>}
                </div>
              </fieldset>
            </li>
          );
        })}
      </ol>
    </Dialog>
  );
}
