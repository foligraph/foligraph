'use client';
/** A field's value, edited in place by its kind: words, a switch, a list, a date, a picture. */
import { useState } from 'react';
import type { Field, FieldValue } from '@foligraph/core';
import { human } from '@/lib/studio/words';
import { AssetImage, pictureType } from '../AssetImage';
import { Editable } from './Editable';
import { PicturePicker } from './PicturePicker';
import { anchorOf, useUi } from './Ui';

export type Save = (value: FieldValue | undefined) => Promise<unknown> | unknown;

/** ISO date and time as <input type="datetime-local"> has it, in the reader's own time. */
export function localTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Typed words as the value a field keeps; undefined: nothing. A number that is none stays as it was typed, and is reported. */
export function read(type: Field['type'], text: string): FieldValue | undefined {
  if (!text) return undefined;
  if (type === 'number') return Number.isNaN(Number(text)) ? text : Number(text);
  if (type === 'json') {
    try {
      return JSON.parse(text) as FieldValue;
    } catch {
      return text;
    }
  }
  return text;
}

const words = (v: FieldValue | undefined) => (v === undefined || v === null ? '' : typeof v === 'object' ? JSON.stringify(v, null, 1) : String(v));
const HEX = /^#[0-9a-f]{3,8}$/i;

/** The colours in a value, by name: shown instead of their codes. */
export function coloursOf(v: FieldValue | undefined): [string, string][] {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return [];
  return Object.entries(v).flatMap(([k, x]) => (typeof x === 'string' && HEX.test(x) ? [[k, x] as [string, string]] : coloursOf(x as FieldValue)));
}

export function Value({ field, label, value, save, autoFocus }: { field: Field; label: string; value: FieldValue | undefined; save: Save; autoFocus?: boolean }) {
  if (field.many && field.type !== 'boolean' && field.type !== 'json') return <Values field={field} label={label} value={value} save={save} autoFocus={autoFocus} />;
  return <One field={field} label={label} value={value} save={save} autoFocus={autoFocus} />;
}

function One({ field, label, value, save, autoFocus }: { field: Field; label: string; value: FieldValue | undefined; save: Save; autoFocus?: boolean }) {
  const ui = useUi();
  const str = typeof value === 'string' ? value : '';
  switch (field.type) {
    case 'boolean':
      return <button type="button" className="tog" role="switch" aria-checked={value === true} aria-label={label} onClick={() => void save(value !== true)} />;
    case 'select':
      return (
        <select aria-label={label} value={str} autoFocus={autoFocus} onChange={(e) => void save(e.target.value || undefined)}>
          <option value="">–</option>
          {str && !field.options?.includes(str) && <option value={str}>{str} (not in the list)</option>}
          {field.options?.map((o) => (
            <option key={o} value={o}>
              {human(o)}
            </option>
          ))}
        </select>
      );
    case 'date':
      return <Day type="date" label={label} value={str.slice(0, 10)} autoFocus={autoFocus} save={save} />;
    case 'datetime':
      return <Day type="datetime-local" label={label} value={localTime(str)} autoFocus={autoFocus} save={(v) => save(typeof v === 'string' ? new Date(v).toISOString() : undefined)} />;
    case 'asset':
      return (
        <button type="button" className="thumb" onClick={(e) => ui.pop(anchorOf(e.currentTarget), <PicturePicker label={label} value={str} onPick={save} />)} aria-label={str ? `Change: ${label}` : `Choose: ${label}`}>
          {str ? <AssetImage name={str}>{pictureType(str) ? 'Picture' : 'File'}</AssetImage> : <span className="tg ghost">Choose</span>}
        </button>
      );
    case 'json':
      return <Json label={label} value={value} save={save} />;
    default:
      return <Editable value={words(value)} label={label} multiline={field.type === 'markdown'} autoFocus={autoFocus} onSave={(t) => save(read(field.type, t))} />;
  }
}

/** A date is kept when its field is left, not at every digit typed. */
function Day({ type, label, value, save, autoFocus }: { type: string; label: string; value: string; save: Save; autoFocus?: boolean }) {
  const [typed, setTyped] = useState<string | null>(null);
  return (
    <input
      type={type}
      aria-label={label}
      value={typed ?? value}
      autoFocus={autoFocus}
      onChange={(e) => setTyped(e.target.value)}
      onBlur={() => {
        if (typed !== null && typed !== value) void save(typed || undefined);
        setTyped(null);
      }}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}

function Json({ label, value, save }: { label: string; value: FieldValue | undefined; save: Save }) {
  const [raw, setRaw] = useState(false);
  const colours = coloursOf(value);
  if (colours.length && !raw) {
    return (
      <button type="button" className="swatches" onClick={() => setRaw(true)} aria-label={`${label}: edit the data`} title="Edit the data">
        {colours.map(([k, c]) => (
          <i key={k} title={k} style={{ background: c }} />
        ))}
      </button>
    );
  }
  return <Editable className="mono" value={words(value)} label={label} multiline autoFocus={raw} onSave={(t) => (setRaw(false), save(read('json', t)))} />;
}

/** A list of values: each is taken out with its ×, a new one is typed or chosen at the end. */
function Values({ field, label, value, save, autoFocus }: { field: Field; label: string; value: FieldValue | undefined; save: Save; autoFocus?: boolean }) {
  const list = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value];
  const set = (next: FieldValue[]) => save(next.length ? next : undefined);
  const ui = useUi();
  return (
    <span className="values">
      {list.map((v, i) => (
        <span key={`${i}:${String(v)}`} className="tg">
          {field.type === 'asset' ? (
            <span className="thumb">
              <AssetImage name={String(v)}>File</AssetImage>
            </span>
          ) : field.type === 'select' ? (
            human(String(v))
          ) : (
            words(v)
          )}
          <button type="button" className="x" aria-label={`Remove ${String(v)}`} onClick={() => void set(list.filter((_, j) => j !== i))}>
            ×
          </button>
        </span>
      ))}
      {field.type === 'select' ? (
        <select aria-label={`Add to ${label}`} value="" autoFocus={autoFocus} onChange={(e) => e.target.value && void set([...list, e.target.value])}>
          <option value="">+</option>
          {field.options?.filter((o) => !list.includes(o)).map((o) => (
            <option key={o} value={o}>
              {human(o)}
            </option>
          ))}
        </select>
      ) : field.type === 'asset' ? (
        <button type="button" className="tg ghost" onClick={(e) => ui.pop(anchorOf(e.currentTarget), <PicturePicker label={label} value="" onPick={(k) => typeof k === 'string' && set([...list, k])} />)}>
          +
        </button>
      ) : (
        <Editable key={list.length} value="" label={`Add to ${label}`} placeholder="+ add" autoFocus={autoFocus} onSave={(t) => (read(field.type, t) === undefined ? undefined : set([...list, read(field.type, t)!]))} />
      )}
    </span>
  );
}
