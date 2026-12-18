'use client';
/** What is in the document side by side: as pictures, and as rows. Both only show and choose. */
import { useMemo, useState, type ReactNode } from 'react';
import { bodyText, shortDate } from '@/lib/studio/content';
import { differences, inShort } from '@/lib/studio/compare';
import { refOf, typeNode } from '@/lib/studio/graph';
import { EVERYTHING } from '@/lib/studio/place';
import { useGraph } from '@/lib/studio/session';
import { stepWalk } from '@/lib/studio/views';
import { human, lower, plural, some } from '@/lib/studio/words';
import type { Field } from '@foligraph/core';
import { AssetImage } from '../AssetImage';
import { useActions } from './actions';
import { markWhole, Sign, Tile } from './Glyph';
import { Mark, markClass, useMarks } from './Marks';
import type { LensProps } from './Studio';
import { useUi } from './Ui';

export interface ListState {
  /** The kind of entries shown alone; null: all of them. */
  kind: string | null;
  setKind: (type: string | null) => void;
}

function useRows({ ids, walk }: LensProps, s: ListState) {
  const g = useGraph();
  const { step } = useUi();
  return useMemo(() => {
    const all = walk && step ? stepWalk(walk, step).kept : ids;
    const by = new Map<string, string[]>();
    for (const p of all) {
      const root = g.rootOf(g.entry(p)!.type);
      const l = by.get(root);
      if (l) l.push(p);
      else by.set(root, [p]);
    }
    const kinds = [...by].map(([type, list]) => ({ type, n: list.length })).sort((a, b) => b.n - a.n);
    const kind = kinds.length === 1 ? kinds[0]!.type : s.kind && by.has(s.kind) ? s.kind : null;
    return { kinds, kind, rows: kind ? by.get(kind)! : all, n: all.length };
  }, [g, ids, walk, step, s.kind]);
}

function Kinds({ doc, kinds, kind, n, set }: { doc: string; kinds: { type: string; n: number }[]; kind: string | null; n: number; set: ListState['setKind'] }) {
  const g = useGraph();
  const act = useActions();
  const { step, setStep } = useUi();
  const keep = kind && (doc === EVERYTHING || refOf(doc).kind === 'library');
  if (kinds.length < 2 && !keep && !step) return null;
  return (
    <div className="kinds">
      {step && (
        <button type="button" className="chip on" onClick={() => setStep(null)}>
          One step of the filter
          <Sign name="x" />
        </button>
      )}
      {kinds.length > 1 && (
        <>
          <button type="button" className="chip" aria-pressed={!kind} onClick={() => set(null)}>
            All <small>{n}</small>
          </button>
          {kinds.map((k) => (
            <button key={k.type} type="button" className="chip" aria-pressed={k.type === kind} onClick={() => set(k.type)}>
              {plural(g.label(k.type))} <small>{k.n}</small>
            </button>
          ))}
        </>
      )}
      {keep && (
        <button type="button" className="lk" onClick={() => void act.newViewOf(kind)}>
          Keep {lower(plural(g.label(kind)))} as a view
        </button>
      )}
    </div>
  );
}

const More = ({ shown, all, onMore }: { shown: number; all: number; onMore: () => void }) =>
  shown < all ? (
    <button type="button" className="chip more-rows" onClick={onMore}>
      Show more ({all - shown} left)
    </button>
  ) : null;

export function GalleryLens(props: LensProps & { state: ListState }) {
  const g = useGraph();
  const ui = useUi();
  const { kinds, kind, rows, n: all } = useRows(props, props.state);
  const [n, setN] = useState(120);
  const marks = useMarks();
  return (
    <div className="body">
      <Kinds doc={props.doc} kinds={kinds} kind={kind} n={all} set={props.state.setKind} />
      <div className="gal">
        {rows.slice(0, n).map((p) => {
          const look = g.look(p);
          const on = ui.chosen === p;
          const bad = ui.findings.get(p)?.some((f) => f.severity === 'error');
          const sign = marks?.sign(p) ?? null;
          return (
            <button key={p} type="button" className={`${on ? 'on' : ''}${markClass(marks, sign)}`.trim() || undefined} aria-current={on || undefined} onClick={() => ui.mark(p)} onDoubleClick={() => ui.enter(p)}>
              <span className="pic" style={{ '--h': look.hue } as React.CSSProperties} onLoadCapture={markWhole}>
                <AssetImage name={look.picture}>{look.glyph ? <Sign name={look.glyph} /> : look.letters}</AssetImage>
              </span>
              {sign && <Mark sign={sign} />}
              <span className="cap">
                <b>
                  {look.name}
                  {bad && <Sign name="alert" label="Has an error" />}
                </b>
                <small>{[kind && g.entry(p)!.type === kind ? '' : look.sub, bodyText(g.entry(p)!)].filter(Boolean).join(' · ') || look.sub}</small>
              </span>
            </button>
          );
        })}
      </div>
      {!rows.length && <p className="empty">Nothing is here yet.</p>}
      <More shown={Math.min(n, rows.length)} all={rows.length} onMore={() => setN(n + 240)} />
    </div>
  );
}

export function TableLens(props: LensProps & { state: ListState }) {
  return useUi().at.level === 'model' ? <TypesTable ids={props.ids} /> : <EntriesTable {...props} />;
}

/** A row is chosen anywhere on it; by keys, on its name. */
function Line({ id, cells }: { id: string; cells: ReactNode[] }) {
  const g = useGraph();
  const ui = useUi();
  const look = g.look(id);
  const on = ui.chosen === id;
  const marks = useMarks();
  const sign = marks?.sign(id) ?? null;
  const c = ui.change?.c;
  const all = c ? [sign ? inShort(differences(c, id)) : '', ...cells] : cells;
  return (
    <tr className={`${on ? 'on' : ''}${markClass(marks, sign)}`.trim() || undefined} onClick={() => ui.mark(id)} onDoubleClick={() => ui.enter(id)}>
      <th scope="row">
        <button type="button" aria-current={on || undefined}>
          <Tile look={look} />
          <span>{look.name}</span>
          {sign && <Mark sign={sign} />}
          {ui.findings.get(id)?.some((f) => f.severity === 'error') && <small className="dot" role="img" aria-label="Has an error" />}
        </button>
      </th>
      {all.map((x, i) => (
        <td key={i} title={typeof x === 'string' ? x : undefined}>
          {x}
        </td>
      ))}
    </tr>
  );
}
function Table({ heads, children }: { heads: [string, ...string[]]; children: ReactNode }) {
  const [name, ...rest] = heads;
  return (
  <div className="tab">
    <table>
      <thead>
        <tr>
          {[name, ...(useMarks() ? ['What changed'] : []), ...rest].map((h) => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>{children}</tbody>
    </table>
  </div>
  );
}

function show(f: Field, v: unknown): string {
  if (v === undefined || v === null || v === '') return '';
  if (Array.isArray(v)) return v.map((x) => show(f, x)).join(', ');
  if (f.type === 'boolean') return v ? 'Yes' : 'No';
  if (f.type === 'select') return human(String(v));
  if (f.type === 'date' || f.type === 'datetime') return shortDate(String(v));
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}

function EntriesTable(props: LensProps & { state: ListState }) {
  const g = useGraph();
  const { kinds, kind, rows, n: all } = useRows(props, props.state);
  const [n, setN] = useState(100);
  const types = useMemo(() => [...new Set(rows.map((p) => g.entry(p)!.type))], [rows, g]);
  /** Of one kind, with what its entries say and point at. */
  const fields = useMemo(() => {
    if (!kind) return [];
    const titles = new Set(types.map((t) => g.titleField(t)));
    const own = new Map(types.flatMap((t) => g.fields(t)).map((f) => [f.name, f]));
    return [...own.values()].filter((f) => !titles.has(f.name) && !f.condition && f.type !== 'asset' && f.type !== 'json' && rows.some((p) => g.entry(p)!.fields[f.name] !== undefined)).slice(0, 5);
  }, [g, kind, types, rows]);
  const links = useMemo(() => {
    if (!kind) return [];
    const own = new Map(types.flatMap((t) => g.links(t)).map((r) => [r.name, r]));
    return [...own.values()].filter((r) => rows.some((p) => g.to(p, r.name).length)).slice(0, 3);
  }, [g, kind, types, rows]);
  const typed = types.length > 1;
  return (
    <div className="body">
      <Kinds doc={props.doc} kinds={kinds} kind={kind} n={all} set={props.state.setKind} />
      {rows.length ? (
        <Table heads={['Name', ...(typed ? ['Type'] : []), ...fields.map((f) => g.fieldLabel(f)), ...links.map((r) => g.relationLabel(r)), 'Who sees it', 'Used in']}>
          {rows.slice(0, n).map((p) => (
            <Line
              key={p}
              id={p}
              cells={[
                ...(typed ? [g.look(p).sub] : []),
                ...fields.map((f) => show(f, g.entry(p)!.fields[f.name])),
                ...links.map((r) => some(g.to(p, r.name).map((x) => g.name(x)))),
                g.conditions(p).map((c) => c.text).join(', ') || 'Everyone',
                some(g.places(p).map((x) => g.name(x))),
              ]}
            />
          ))}
        </Table>
      ) : (
        <p className="empty">{props.walk ? 'Nothing passes the rules of this view.' : 'Nothing is here yet.'}</p>
      )}
      <More shown={Math.min(n, rows.length)} all={rows.length} onMore={() => setN(n + 200)} />
    </div>
  );
}

function TypesTable({ ids }: { ids: string[] }) {
  const g = useGraph();
  return (
    <div className="body">
      <Table heads={['Type', 'Entries', 'A kind of', 'Fields', 'Links to', 'What it is for']}>
        {ids.map((id) => {
          const name = id.slice(typeNode('').length);
          const t = g.mm.types[name]!;
          return <Line key={id} id={id} cells={[String(g.of(name).length), t.extends ? g.label(t.extends) : '', some(g.fields(name).map((f) => g.fieldLabel(f)), 4), some(g.groups(id).filter((x) => x.way === 'out').map((x) => x.label), 3), t.description ?? '']} />;
        })}
      </Table>
    </div>
  );
}
