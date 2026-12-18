'use client';
/** One way to choose: type a few letters, what exists comes first, something new after it. Enter takes the first. */
import { Fragment, useEffect, useId, useRef, useState } from 'react';
import type { NodeLook } from '@/lib/studio/graph';
import { Sign, Tile, type SignName } from './Glyph';
import { useUi } from './Ui';

export interface Choice {
  key: string;
  label: string;
  sub?: string;
  look?: NodeLook;
  sign?: SignName;
  /** The keys that do the same. */
  keys?: string;
  /** The heading it stands under: those of one stand together. */
  part?: string;
  /** Makes something. */
  isNew?: boolean;
  run: () => void;
}

const SHOWN = 60;
export const matches = (q: string, ...words: (string | undefined)[]): boolean => !q || words.some((w) => w?.toLowerCase().includes(q.toLowerCase()));

/** `start`: what is typed already. */
export function Picker({ title, placeholder, items, note, start = '' }: { title?: string; placeholder: string; items: (q: string) => Choice[]; note?: string; start?: string }) {
  const ui = useUi();
  const [q, setQ] = useState(start);
  const [k, setK] = useState(0);
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const all = items(q.trim());
  const shown = all.slice(0, SHOWN);
  const at = Math.min(k, shown.length - 1);

  useEffect(() => void input.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    list.current?.querySelectorAll('[role=option]')[at]?.scrollIntoView({ block: 'nearest' });
  }, [at]);

  const take = (c: Choice) => {
    ui.pop(null);
    c.run();
  };

  return (
    <>
      {title && <h4>{title}</h4>}
      <input
        ref={input}
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setK(0);
        }}
        placeholder={placeholder}
        aria-label={title ?? placeholder}
        autoComplete="off"
        spellCheck={false}
        role="combobox"
        aria-expanded="true"
        aria-controls={id}
        aria-activedescendant={shown.length ? `${id}-${at}` : undefined}
        onKeyDown={(e) => {
          const n = shown.length;
          if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && n) {
            e.preventDefault();
            setK((at + (e.key === 'ArrowDown' ? 1 : n - 1)) % n);
          } else if (e.key === 'Enter' && n) {
            e.preventDefault();
            take(shown[at]!);
          }
        }}
      />
      <div className="list" id={id} role="listbox" ref={list}>
        {shown.map((c, i) => (
          <Fragment key={c.key}>
            {c.part !== shown[i - 1]?.part && (c.part ? <h5>{c.part}</h5> : i > 0 && <hr />)}
            <button id={`${id}-${i}`} type="button" role="option" aria-selected={i === at} tabIndex={-1} className={`${c.isNew ? 'new' : ''}${i === at ? ' k' : ''}`} onClick={() => take(c)} onPointerMove={() => i !== at && setK(i)}>
            {c.look ? <Tile look={c.look} /> : c.sign || c.isNew ? (
              <span className="tile plain">
                <Sign name={c.sign ?? 'plus'} />
              </span>
            ) : null}
            <span className="what">{c.label}</span>
            {c.sub !== undefined && <small>{c.sub}</small>}
            {c.keys && <kbd>{c.keys}</kbd>}
            </button>
          </Fragment>
        ))}
        {all.length > SHOWN && <p>{all.length - SHOWN} more. Type a few letters to narrow them.</p>}
      </div>
      {/* A search that finds nothing that exists says so, and what to do next (out of the list, which holds choices only). */}
      {q.trim() && !shown.some((c) => !c.isNew) && (
        <p role="status">{shown.length ? `Nothing is called “${q.trim()}” yet: make it new, or try another word.` : 'Nothing matches. Try another word.'}</p>
      )}
      {note && <p>{note}</p>}
    </>
  );
}
