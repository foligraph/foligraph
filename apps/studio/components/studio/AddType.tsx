'use client';
/**
 * The one window in which a type gets another: a new one by its name, or one
 * that exists, what it is to the type at hand, and how many of it there may
 * be. The same from the button beside the title, the + of a card, and a line
 * that is drawn from one.
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { addSubtype, addType } from '@/lib/studio/create';
import { typeNode } from '@/lib/studio/graph';
import { countSign, giveRole, LINKS, ROLES, type Count, type Role } from '@/lib/studio/model';
import { useGraph, useStudio } from '@/lib/studio/session';
import { lower, plural, titled } from '@/lib/studio/words';
import { Tile } from './Glyph';
import { matches } from './Picker';
import { useUi } from './Ui';

const COUNTS: { label: string; count: Count }[] = [
  { label: 'At most one', count: { many: false, required: false } },
  { label: 'Exactly one', count: { many: false, required: true } },
  { label: 'Any number', count: { many: true, required: false } },
  { label: 'One or more', count: { many: true, required: true } },
];
const same = (a: Count, b: Count) => a.many === b.many && a.required === b.required;

/** How many of one type an entry of another may have. `set` is told it in words too. */
export function HowMany({ from, to, now, set }: { from: string; to: string; now: Count; set: (count: Count, words: string) => void }) {
  const what = `How many ${plural(lower(to))} for one ${lower(from)}?`;
  return (
    <>
      <h4>{what}</h4>
      <div className="opts" role="group" aria-label={what}>
        {COUNTS.map((c) => (
          <button key={c.label} type="button" aria-pressed={same(c.count, now)} onClick={() => !same(c.count, now) && set(c.count, lower(c.label))}>
            {c.label} <small>{countSign(c.count)}</small>
          </button>
        ))}
      </div>
    </>
  );
}

/** What a type can be to another, said of the one that is added. */
const SAYS: Record<Role, [string, string]> = {
  own: ['Belongs to', 'lives only there'],
  part: ['Part of', 'others may have it too'],
  link: ['Linked from', 'stands on its own'],
  kind: ['A kind of', 'has all that it has'],
};

/** `to`: the type that is added, where it is known already. `start`: a name that is typed already. `group`: where a new one goes. `placed`: told the name of a new one before it is drawn. `on`: says on the graph what is asked about while the window is open. */
export function AddType({ type, to = null, start = '', group, placed, on }: { type: string; to?: string | null; start?: string; group?: string; placed?: (made: string) => void; on?: () => () => void }) {
  const g = useGraph();
  const ui = useUi();
  const { editModel } = useStudio();
  const id = useId();
  const [q, setQ] = useState(start);
  const [picked, setPicked] = useState(to);
  const [k, setK] = useState(-1);
  const [role, setRole] = useState<Role | null>(null);
  const [count, setCount] = useState<Count>({ many: true, required: false });
  const [words, setWords] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const answers = useRef<HTMLDivElement>(null);
  /** On to the question, once it is known what is added. */
  const ask = () => requestAnimationFrame(() => answers.current?.querySelector<HTMLInputElement>('input:not(:disabled)')?.focus({ preventScroll: true }));
  useEffect(() => void (to ? ask() : input.current?.focus({ preventScroll: true })), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => on?.(), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => void list.current?.querySelectorAll('[role=option]')[k]?.scrollIntoView({ block: 'nearest' }), [k]);

  const whole = g.label(type);
  const name = q.trim();
  // Who types the whole name of one that exists means that one.
  const other = picked ?? g.types().find((t) => !!name && g.label(t).toLowerCase() === name.toLowerCase()) ?? null;
  const called = other ? g.label(other) : titled(name);
  const there = picked ? [] : g.types().filter((t) => matches(name, g.label(t)));
  /** Why it cannot be that; null: it can. */
  const not = (r: Role): string | null => {
    if (!other || giveRole(g.mm, type, other, r, { words }) !== g.mm) return null;
    return r === 'kind' && g.mm.types[other]!.extends !== type ? (other === type ? 'not of itself' : `${lower(whole)} is a kind of it`) : 'it is already';
  };
  const says = role && not(role) === null ? role : null;
  const ready = !!called && !!says;

  const pick = (t: string | null) => {
    setPicked(t);
    setK(-1);
    if (t) ask();
    else requestAnimationFrame(() => input.current?.select());
  };
  const add = () => {
    if (!called) return input.current?.focus();
    if (!says) return ask();
    ui.pop(null);
    let made = '';
    const link = says === 'link' && words.trim();
    void editModel(link ? `${whole} ${lower(words.trim())} ${lower(called)}` : `${called}: ${lower(SAYS[says][0])} ${lower(whole)}`, (mm) => {
      if (other) return giveRole(mm, type, other, says, { count, words });
      const out = says === 'kind' ? addSubtype(mm, type, name) : addType(mm, name, group);
      if (!out) return mm;
      // Told once, though an edit may be run again.
      if (out.name !== made) {
        made = out.name;
        placed?.(made);
      }
      return says === 'kind' ? out.mm : giveRole(out.mm, type, out.name, says, { count, words });
    }).then((ok) => ok && (other ?? made) && ui.build(other ?? made));
  };
  const keys = (e: KeyboardEvent) => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && there.length) {
      e.preventDefault();
      setK((k + (e.key === 'ArrowDown' ? 1 : there.length)) % there.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (there[k]) pick(there[k]);
      else add();
    }
  };

  return (
    <div className="adding" onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).type === 'radio' && add()}>
      <h4>Add to {whole}</h4>
      {picked ? (
        <div className="is">
          <Tile look={g.look(typeNode(picked))} />
          <b>{called}</b>
          <button type="button" className="lk" onClick={() => pick(null)}>
            Another
          </button>
        </div>
      ) : (
        <>
          <input
            ref={input}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setK(-1);
            }}
            onKeyDown={keys}
            placeholder="Name a new type, or find one"
            aria-label="Name a new type, or find one"
            role="combobox"
            aria-expanded={there.length > 0}
            aria-controls={id}
            aria-activedescendant={there[k] ? `${id}-${k}` : undefined}
            autoComplete="off"
            spellCheck={false}
          />
          {there.length > 0 && (
            <div className="list" id={id} role="listbox" aria-label="Types that exist" ref={list}>
              <h5>Or take one that exists</h5>
              {there.map((t, i) => (
                <button key={t} id={`${id}-${i}`} type="button" role="option" aria-selected={i === k} tabIndex={-1} className={i === k ? 'k' : ''} onClick={() => pick(t)} onPointerMove={() => i !== k && setK(i)}>
                  <Tile look={g.look(typeNode(t))} />
                  <span className="what">{g.label(t)}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
      <h4>{called ? `What is ${other ? called : `the new type “${called}”`}?` : 'What is it?'}</h4>
      <div className="answers" role="radiogroup" aria-label={`What it is to ${whole}`} ref={answers}>
        {ROLES.map((r) => {
          const no = not(r);
          return (
            <label key={r} className={no ? 'no' : ''}>
              <input type="radio" name={id} checked={says === r} disabled={!!no} onChange={() => setRole(r)} />
              <b>
                {SAYS[r][0]} {whole}
              </b>
              <small>{no ?? SAYS[r][1]}</small>
            </label>
          );
        })}
      </div>
      {says === 'link' && (
        <label className="called">
          <span>{whole}</span>
          <input value={words} onChange={(e) => setWords(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder={LINKS.label} aria-label="What the link is called" autoComplete="off" spellCheck={false} />
          <span>{called || 'it'}</span>
        </label>
      )}
      {says && says !== 'kind' && <HowMany from={whole} to={called || 'of them'} now={count} set={setCount} />}
      <div className="pop-foot">
        <button type="button" className="btn primary" disabled={!ready} onClick={add}>
          Add
        </button>
      </div>
    </div>
  );
}
