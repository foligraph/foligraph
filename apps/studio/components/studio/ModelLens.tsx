'use client';
/**
 * The graph the model is built on: types as cards with their attributes, the
 * groups they are in, and the relations as named lines. Everything is made,
 * named, changed and deleted where it is drawn; a small window beside it
 * holds the rest.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { areaAt, cardAt, chartOf, keep, keepAll, NOTHING_PUT, openGroups, readPut, shapeOf, type Area, type Card, type Chart, type Join, type Point, type Put, type Wire } from '@/lib/studio/chart';
import { groupNode, refOf, typeNode, type NodeLook } from '@/lib/studio/graph';
import { changeType } from '@/lib/studio/model';
import { TYPES } from '@/lib/studio/place';
import { useGraph, useStudio } from '@/lib/studio/session';
import { count, lower } from '@/lib/studio/words';
import { useWorkspace } from '@/lib/workspace';
import { IconButton } from '../Frame';
import { kindLabel, useActions } from './actions';
import { Editable } from './Editable';
import { Sign, Tile } from './Glyph';
import { FieldSettings, RelationSettings, TypeSettings, While } from './ModelWindows';
import type { LensProps } from './Studio';
import { anchorOf, besideOf, useUi, type Anchor } from './Ui';
import { useSheet, type Sight } from './useSheet';

/** As each was left, as long as the Studio is open: what was seen of it. */
const left = new Map<string, Sight | null>();
/** Short names for the kinds of attributes, beside their names. */
const SHORT: Record<string, string> = { text: 'text', markdown: 'long text', number: 'number', boolean: 'yes or no', select: 'list', date: 'date', datetime: 'time', asset: 'picture', json: 'data' };

/** Where the person put things: kept in their browser, so that moving a card is no edit of the model. */
function usePut(doc: string): [Put, (change: (p: Put) => Put) => void] {
  const root = useWorkspace().session?.root ?? '';
  const key = `foligraph-studio-model:${root}:${doc}`;
  const [put, set] = useState<Put>(() => {
    try {
      return readPut(localStorage.getItem(key));
    } catch {
      return NOTHING_PUT;
    }
  });
  const change = useCallback(
    (to: (p: Put) => Put) =>
      set((p) => {
        const next = to(p);
        try {
          localStorage.setItem(key, JSON.stringify(next));
        } catch {
          /* no storage: kept as long as it is shown */
        }
        return next;
      }),
    [key],
  );
  return [put, change];
}

/** Something on its way: moved with the pointer, or a line drawn from a type. */
type Held = { kind: 'move'; id: string; by: Point } | { kind: 'line'; from: string; to: Point; over: string | null };

export function ModelLens({ doc }: LensProps) {
  const g = useGraph();
  const ui = useUi();
  const act = useActions();
  const { editModel, undo, canUndo } = useStudio();
  const group = doc === TYPES ? null : (refOf(doc) as { name: string }).name;
  const [put, setPut] = usePut(doc);
  const [held, setHeld] = useState<Held | null>(null);
  /** The line whose window is open. */
  const [line, setLine] = useState<string | null>(null);
  /** A line that is asked about: it is drawn, and no relation yet. */
  const [asked, setAsked] = useState<{ from: string; to: string | Point } | null>(null);
  const [field, setField] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const sel = ui.chosen && refOf(ui.chosen).kind === 'type' ? ui.chosen : null;
  const chosenType = sel?.slice(5) ?? null;
  // A model that was changed is not arranged anew: what was there stays where it is.
  const shape = useMemo(() => shapeOf(g), [g]);
  const [model, setModel] = useState(shape);
  const now = useRef<Chart>(null!);
  if (model !== shape) {
    setModel(shape);
    const was = now.current;
    setPut((p) => keepAll(was, p));
  }
  const chart = useMemo(() => chartOf(g, group, put, chosenType), [g, group, put, chosenType]);
  now.current = chart;

  // ---------- the sheet ----------
  const view = useSheet({
    first: left.get(doc) ?? null,
    largest: 1,
    // A row of a type is 26 px: fitted on its own, the chart keeps them at least 24 px, as WCAG 2.2 asks of a target.
    smallest: 24 / 26,
    bounds: () => {
      const { x, y, w, h } = now.current.room;
      // With room above for the tools of a type, and below for those of the graph.
      return w ? { x1: x, x2: x + w, y1: y - 24, y2: y + h + 60 } : null;
    },
    onSight: (s) => {
      body.current?.classList.toggle('far', s.k < 0.5);
      body.current?.style.setProperty('--k', String(s.k));
    },
    take: (e, at) => take(e, at),
  });
  const { body } = view;
  const { fit, bring } = view;
  useLayoutEffect(() => {
    if (view.held.current) view.look(view.held.current);
    else if (!held) fit();
  }, [chart, fit]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => void left.set(doc, view.held.current), [doc, view.held]);

  // What is chosen anywhere is brought here: its group is opened, and it is seen.
  useEffect(() => {
    const own = chosenType && g.mm.types[chosenType]?.group;
    if (own && !openGroups(g, group, put).has(own)) setPut((p) => ({ ...p, groups: { ...p.groups, [own]: true } }));
  }, [chosenType, g]); // eslint-disable-line react-hooks/exhaustive-deps
  const there = !!sel && chart.cards.some((c) => c.id === sel);
  useEffect(() => {
    const c = there && now.current.cards.find((x) => x.id === sel);
    if (c && view.held.current) bring(c);
  }, [sel, there]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- windows ----------
  /** A part of the sheet as it is on the screen. */
  const onScreen = (r: Point & { w?: number; h?: number }): Anchor => {
    const b = body.current!.getBoundingClientRect();
    const s = view.sight.current;
    const [x, y] = [b.left + s.x + r.x * s.k, b.top + s.y + r.y * s.k];
    return besideOf({ left: x, top: y, right: x + (r.w ?? 0) * s.k, bottom: y + (r.h ?? 0) * s.k });
  };
  const openLine = (j: Join, at: Anchor, key: string) => ui.pop(at, <While on={() => (setLine(key), () => setLine(null))}><RelationSettings key={j.key} join={j} moved={(to) => openLine(to, at, to.key)} /></While>, { label: 'The relation' });
  const openField = (type: string, name: string, at: Anchor) => ui.pop(at, <While on={() => (setField(`${type}.${name}`), () => setField(null))}><FieldSettings type={type} name={name} /></While>, { label: 'The attribute' });
  /** A line drawn from a type, or its + pressed: the window that gives it another, with the other end as it is known. */
  const ask = (from: string, to: string | null, at: Point, within?: string) => {
    const end = to ? now.current.cards.find((c) => c.type === to) : null;
    act.giveType(onScreen(end ?? at), from, {
      to: to ?? undefined,
      group: to ? undefined : (within ?? ''),
      on: () => (setAsked({ from, to: to ?? at }), () => setAsked(null)),
      // A new one stands where the line was let go, by the corner of its area.
      placed: (made) => {
        const area = within && now.current.areas.find((a) => a.id === groupNode(within));
        setPut((p) => ({ ...p, at: { ...p.at, [typeNode(made)]: [Math.round(at.x - (area ? area.x : 0)), Math.round(at.y - (area ? area.y : 0))] } }));
      },
    });
  };
  /** The + of a card without a pointer: the window beside the card, the other type found in it. */
  const link = (type: string) => {
    const c = now.current.cards.find((x) => x.type === type)!;
    act.giveType(onScreen(c), type);
  };

  // ---------- folding ----------
  const foldGroup = (name: string, open: boolean) => {
    setPut((p) => ({ ...p, groups: { ...p.groups, [name]: open } }));
    if (!open && chosenType && g.mm.types[chosenType]?.group === name) ui.mark(null);
  };
  const foldAll = (open: boolean) => {
    setPut((p) => ({ ...p, groups: Object.fromEntries(g.groupNames().map((n) => [n, open])) }));
    if (!open) ui.mark(null);
    view.held.current = null;
  };
  const unfold = (w: Wire) => {
    for (const id of [w.from, w.to]) if (chart.areas.some((a) => a.id === id && !a.open)) foldGroup(id.slice(6), true);
  };

  // ---------- by pointer ----------
  const idOf = (e: { target: EventTarget }) => (e.target as Element).closest<HTMLElement>('[data-n]')?.dataset.n ?? null;
  /** What was taken is drawn where the pointer is; where it is let go, it stays, and the rest makes room. */
  const shift = useRef<Point>({ x: 0, y: 0 });
  function take(e: PointerEvent, at: Point) {
    const el = e.target as Element;
    if (el.closest('.bar2, .wn') || el.closest('[contenteditable]')?.contains(document.activeElement)) return false;
    const from = el.closest<HTMLElement>('[data-port]')?.dataset.port;
    if (from) {
      return {
        move: (p: Point) => setHeld({ kind: 'line', from, to: p, over: cardAt(now.current, p)?.type ?? null }),
        drop: (p: Point) => {
          setHeld(null);
          if (Number.isNaN(p.x)) return;
          const c = cardAt(now.current, p);
          if (c) return ask(from, c.type, c);
          const area = areaAt(now.current, p);
          ask(from, null, p, area?.id.slice(6));
        },
      };
    }
    const id = idOf(e);
    const it = id && (now.current.cards.find((c) => c.id === id) ?? now.current.areas.find((a) => a.id === id));
    // An open area is moved by its name: anywhere else on it, the sheet is.
    if (!it || (it.open && !('type' in it) && !el.closest('button'))) return null;
    return {
      move: (p: Point) => {
        shift.current = { x: p.x - at.x, y: p.y - at.y };
        setHeld({ kind: 'move', id: it.id, by: shift.current });
      },
      drop: (p: Point) => {
        setHeld(null);
        if (Number.isNaN(p.x)) return;
        const to = { x: it.x + p.x - at.x, y: it.y + p.y - at.y };
        const onto = 'type' in it ? areaAt(now.current, p) : null;
        const name = onto?.id.slice(6);
        if (onto && name && 'type' in it && name !== it.group) {
          // Dropped into another group, it is of that group.
          void editModel(`${g.label(it.type)} is in ${onto.name}`, (mm) => changeType(mm, it.type, { group: name })).then((ok) => {
            if (ok) setPut((q) => ({ ...q, groups: { ...q.groups, [name]: true }, at: onto.open ? { ...q.at, [it.id]: [Math.round(to.x - onto.x), Math.round(to.y - onto.y)] } : omit(q.at, it.id) }));
          });
          return;
        }
        setPut((q) => keep(now.current, q, it.id, to));
      },
    };
  }

  // ---------- by keys: to the nearest card in that direction ----------
  const key = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || (e.target as Element).closest('[contenteditable], input')) return;
    if (e.key === '+' || e.key === '=') return view.zoom(1.25);
    if (e.key === '-') return view.zoom(0.8);
    if (e.key === '0') return view.all();
    const dir = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    const id = idOf(e);
    if (!dir || !id) return;
    e.preventDefault();
    const all = [...chart.cards, ...chart.areas.filter((a) => !a.open)];
    const from = all.find((x) => x.id === id);
    if (!from) return;
    let best: { it: Card | Area; far: number } | null = null;
    for (const s of all) {
      const [x, y] = [s.x - from.x, s.y - from.y];
      const along = x * dir[0] + y * dir[1];
      const aside = Math.abs(x * dir[1]) + Math.abs(y * dir[0]);
      if (along > 4 && aside <= along * 1.5 && (!best || along + 2 * aside < best.far)) best = { it: s, far: along + 2 * aside };
    }
    if (!best) return;
    const { it } = best;
    if ('type' in it) ui.mark(it.id);
    bring(it);
    requestAnimationFrame(() => body.current?.querySelector<HTMLElement>(`[data-n="${CSS.escape(it.id)}"] [data-main]`)?.focus({ preventScroll: true }));
  };

  // ---------- what is drawn ----------
  const moved = held?.kind === 'move' ? held : null;
  const drawn = useMemo(() => (moved ? shifted(chart, moved.id, moved.by) : chart), [chart, moved]);
  const lit = over ?? sel ?? line;
  /** Between what is open, or not: the lines to what is folded are fainter until they are asked about. */
  const faint = useMemo(() => new Set(chart.areas.filter((a) => !a.open).map((a) => a.id)), [chart]);
  const isLit = (w: Wire) => !lit || w.key === lit || w.key === line || w.from === lit || w.to === lit || w.joins.some((j) => j.key === line);
  const near = useMemo(() => new Set(lit ? chart.wires.filter((w) => w.from === lit || w.to === lit || w.key === lit).flatMap((w) => [w.from, w.to]) : []), [lit, chart]);
  const on = sel ? drawn.cards.find((c) => c.id === sel) : undefined;
  const from = held?.kind === 'line' ? held.from : asked?.from;
  const source = from ? drawn.cards.find((c) => c.type === from) : undefined;
  const to = held?.kind === 'line' ? held.to : asked && typeof asked.to !== 'string' ? asked.to : undefined;
  const target = held?.kind === 'line' ? held.over : asked && typeof asked.to === 'string' ? asked.to : null;
  const end = target ? drawn.cards.find((c) => c.type === target) : undefined;
  const aim = to ?? (end && { x: end.x + (end.x > (source?.x ?? 0) ? 0 : end.w), y: end.y + 23 });

  // Cards are drawn again only when they change: what they call is kept in one place.
  const doing = useRef<CardActs>(null!);
  doing.current = {
    pick: (c) => ui.mark(c.id),
    fold: (c) => setPut((p) => ({ ...p, shut: { ...p.shut, [c.type]: c.open } })),
    rename: (c, v) => {
      ui.setFresh(null);
      return editModel(`Renamed ${g.label(c.type)} to ${v}`, (mm) => changeType(mm, c.type, { label: v }));
    },
    field: (c, name, el) => {
      ui.mark(c.id);
      openField(c.type, name, besideOf(sideOf(el, body.current!, c.id)));
    },
    add: (c, el) => {
      ui.mark(c.id);
      act.newField(anchorOf(el), c.type, (name) => requestAnimationFrame(() => {
        const at = now.current.cards.find((x) => x.type === c.type);
        if (at) openField(c.type, name, onScreen({ ...at, y: at.y + 46 + 26 * Math.max(0, at.rows.length - 2) }));
      }));
    },
    tie: (c, tie, el) => {
      const j = joinOf(tie);
      if (j) openLine(j, besideOf(sideOf(el, body.current!, c.id)), tie);
    },
    base: (name) => ui.build(name),
    link: (c) => link(c.type),
  };

  return (
    <div
      ref={body}
      className={`body net chart${held ? ' holding' : ''}${held?.kind === 'line' ? ' drawing' : ''}`}
      {...view.on}
      onPointerOver={(e) => !view.busy() && setOver((e.target as Element).closest<HTMLElement>('[data-w]')?.dataset.w ?? null)}
      onPointerLeave={() => setOver(null)}
      onKeyDown={key}
      onScroll={(e) => e.currentTarget.scrollTo(0, 0)}
      onClickCapture={(e) => {
        if (view.dragged()) e.stopPropagation();
      }}
      onClick={(e) => {
        const el = e.target as Element;
        if (!el.closest('[data-n], .tools, .bar2, .wn, [data-w]')) ui.mark(null);
      }}
      onDoubleClick={(e) => {
        const el = e.target as Element;
        if (el.closest('[data-n]:not(.area), .tools, .bar2, .wn, button')) return;
        const p = view.toSheet(e);
        const area = areaAt(chart, p);
        const name = area?.id.slice(6) ?? group ?? undefined;
        act.newType({ left: e.clientX, top: e.clientY, bottom: e.clientY }, name, (type) =>
          setPut((q) => ({ ...q, at: { ...q.at, [typeNode(type)]: [Math.round(p.x - 20 - (area?.x ?? 0)), Math.round(p.y - 22 - (area?.y ?? 0))] } })),
        );
      }}
    >
      <div ref={view.sheet} className="sheet">
        {drawn.areas.map((a) => (
          <AreaBox key={a.id} a={a} hue={g.hue(a.types[0]!)} lit={near.has(a.id)} held={moved?.id === a.id} fold={() => foldGroup(a.id.slice(6), !a.open)} tie={(key, el) => joinOf(key) && openLine(joinOf(key)!, besideOf(el.getBoundingClientRect()), key)} />
        ))}
        <svg aria-hidden="true">
          {drawn.wires.map((w) => (
            <g key={w.key} data-w={w.key} className={`w ${w.kind}${isLit(w) ? '' : ' dim'}${!lit && (faint.has(w.from) || faint.has(w.to)) ? ' far' : ''}${w.key === line ? ' on' : ''}`} onClick={(e) => pickWire(w, e)}>
              <path className="hit" d={w.d} />
              <path className="ln" d={w.d} />
              <path className="tp" d={w.tip} />
            </g>
          ))}
        </svg>
        {drawn.cards.map((c) => (
          <CardBox key={c.id} c={c} look={g.look(c.id)} on={c.id === sel} fresh={ui.fresh === c.id} aim={held?.kind === 'line' && held.over === c.type} held={moved?.id === c.id} bad={!!ui.findings.get(c.id)?.length} field={field?.startsWith(`${c.type}.`) ? field.slice(c.type.length + 1) : null} acts={doing} label={g.fieldLabel} baseName={g.label(g.mm.types[c.type]?.extends ?? '')} />
        ))}
        {drawn.wires.map((w) =>
          (w.text && !w.quiet) || w.key === over || w.key === line || (sel && w.text && (w.from === sel || w.to === sel)) ? (
            <button key={w.key} type="button" data-w={w.key} title={w.title} className={`wn${isLit(w) ? '' : ' dim'}${w.key === line ? ' on' : ''}`} style={{ left: w.at.x, top: w.at.y }} onClick={(e) => pickWire(w, e)}>
              {w.text || 'a kind of'}
              {w.how && <small>{w.how}</small>}
            </button>
          ) : null,
        )}
        {source && aim && (
          <svg aria-hidden="true" className="pull">
            <path d={pullOf(source, aim)} />
          </svg>
        )}
        {held?.kind === 'line' && (
          <span className="pull-says" style={{ left: held.to.x + 14, top: held.to.y + 14 }}>
            {g.label(held.from)} to {held.over ? lower(g.label(held.over)) : 'a new type'}
          </span>
        )}
        {on && !held && (
          <div className="bar2" role="toolbar" aria-label={g.label(on.type)} style={{ left: on.x, top: on.y - 8 }}>
            <button type="button" onClick={() => ui.pop(onScreen(on), <TypeSettings type={on.type} />, { label: g.label(on.type) })}>
              Settings
            </button>
            <button type="button" className="bad" onClick={(e) => act.remove(on.id, anchorOf(e.currentTarget))}>
              Delete
            </button>
          </div>
        )}
      </div>
      {!chart.cards.length && !chart.areas.length && <p className="pad note">There is no type yet. Double click anywhere to make the first one.</p>}
      <div className="tools make" role="group" aria-label="Build the model">
        {chart.areas.some((a) => a.open) && (
          <button type="button" className="chip" onClick={() => foldAll(false)}>
            Collapse all
          </button>
        )}
        {chart.areas.some((a) => !a.open) && (
          <button type="button" className="chip" onClick={() => foldAll(true)}>
            Expand all
          </button>
        )}
        <button type="button" className="chip" aria-pressed={chart.rows} title="List the attributes of every type" onClick={() => setPut((p) => ({ ...p, rows: !chart.rows, shut: {} }))}>
          Attributes
        </button>
        {canUndo && <IconButton name="undo" label="Undo the last edit (⌘Z)" onClick={() => void undo()} />}
        <span className="key">
          <i className="part" /> made of <i className="link" /> linked to <i className="kind" /> a kind of
        </span>
      </div>
      <div className="tools" role="group" aria-label="The graph">
        <IconButton name="plus" label="Larger (+)" onClick={() => view.zoom(1.25)} />
        <IconButton name="minus" label="Smaller (−)" onClick={() => view.zoom(0.8)} />
        <IconButton name="fit" label="All of it (0)" onClick={view.all} />
        <IconButton
          name="again"
          label="Arrange it again"
          onClick={() => {
            view.held.current = null;
            setPut((p) => ({ ...p, at: {} }));
          }}
        />
      </div>
    </div>
  );

  function joinOf(key: string): Join | null {
    const [relation, a, b] = key.split('|') as [string, string, string];
    return a && b ? { key, relation: relation === '<' ? null : relation, from: a, to: b } : null;
  }
  function pickWire(w: Wire, e: { clientX: number; clientY: number }) {
    if (w.joins.length > 1) return unfold(w);
    openLine(w.joins[0]!, { left: e.clientX - 20, top: e.clientY - 20, bottom: e.clientY + 16 }, w.key);
  }
}

const omit = (at: Put['at'], id: string): Put['at'] => Object.fromEntries(Object.entries(at).filter(([k]) => k !== id));

/** A row of a card, as wide as its card: a window opens beside the card and not over it. */
function sideOf(row: Element, body: Element, card: string) {
  const r = row.getBoundingClientRect();
  const c = body.querySelector(`[data-n="${CSS.escape(card)}"]`)?.getBoundingClientRect() ?? r;
  return { left: c.left, right: c.right, top: r.top - 8, bottom: r.bottom };
}

const pullOf = (c: Card, p: Point) => {
  const [x, y] = [c.x + c.w, c.y + 23];
  const far = Math.max(30, Math.abs(p.x - x) / 2);
  return `M${x} ${y}C${x + far} ${y} ${p.x - (p.x > x ? far : 0)} ${p.y} ${p.x} ${p.y}`;
};

/** What is held goes with the pointer, an area with its cards; its lines are drawn again when it is let go. */
function shifted(chart: Chart, id: string, by: Point): Chart {
  const area = chart.areas.find((a) => a.id === id);
  const goes = (x: { id: string }) => x.id === id || (!!area?.open && chart.cards.some((c) => c.id === x.id && typeGroup(c) === id));
  const put = <T extends Point & { id: string }>(x: T): T => (goes(x) ? { ...x, x: x.x + by.x, y: x.y + by.y } : x);
  return { ...chart, cards: chart.cards.map(put), areas: chart.areas.map(put), wires: chart.wires.filter((w) => ![w.from, w.to].some((e) => goes({ id: e }))) };
}
const typeGroup = (c: Card) => (c.group ? `group:${c.group}` : null);

interface CardActs {
  pick: (c: Card) => void;
  fold: (c: Card) => void;
  rename: (c: Card, name: string) => unknown;
  field: (c: Card, name: string, el: Element) => void;
  add: (c: Card, el: Element) => void;
  tie: (c: Card, tie: string, el: Element) => void;
  base: (type: string) => void;
  link: (c: Card) => void;
}

const CardBox = memo(
  function CardBox({ c, look, on, fresh, aim, held, bad, field, acts, label, baseName }: { c: Card; look: NodeLook; on: boolean; fresh: boolean; aim: boolean; held: boolean; bad: boolean; field: string | null; acts: React.RefObject<CardActs>; label: (f: Extract<Card['rows'][number], { kind: 'field' }>['field']) => string; baseName: string }) {
    const act = () => acts.current;
    return (
      <div data-n={c.id} className={`cd${on ? ' on' : ''}${aim ? ' aim' : ''}${held ? ' held' : ''}`} style={{ left: c.x, top: c.y, width: c.w, height: c.h }} onClick={(e) => e.target === e.currentTarget && act().pick(c)}>
        <div className="hd">
          <Tile look={look} />
          {on ? (
            <span className="nn" data-main tabIndex={-1}>
              <Editable as="span" value={look.name} label="Name of the type" autoFocus={fresh} onSave={(v) => act().rename(c, v)} />
              <small>{look.sub}</small>
            </span>
          ) : (
            <button type="button" className="nn" data-main title={`${look.name}\n${look.sub}`} onClick={() => act().pick(c)}>
              <b>{look.name}</b>
              <small>{look.sub}</small>
            </button>
          )}
          {bad && <Sign name="alert" label="The checks say something of it" />}
          <IconButton name={c.open ? 'minus' : 'plus'} label={`${c.open ? 'Fold away' : 'Show'} the attributes of ${lower(look.name)}`} onClick={() => act().fold(c)} />
        </div>
        {c.open && (
          <div className="rows">
            {c.rows.map((r) =>
              r.kind === 'field' ? (
                <button key={r.field.name} type="button" className={`at${field === r.field.name ? ' on' : ''}${r.field.role === 'title' ? ' names' : ''}`} title={r.field.role === 'title' ? 'It names the entry' : undefined} onClick={(e) => act().field(c, r.field.name, e.currentTarget)}>
                  <i className={r.field.required ? 'must' : ''} role="img" aria-label={r.field.required ? 'Needed' : 'Optional'} />
                  <span>{label(r.field)}</span>
                  <small title={kindLabel(r.field.type)}>{r.field.many && r.field.type !== 'select' ? `${SHORT[r.field.type] ?? r.field.type}, many` : (SHORT[r.field.type] ?? r.field.type)}</small>
                </button>
              ) : r.kind === 'base' ? (
                <button key="base" type="button" className="at more" onClick={() => act().base(r.from)}>
                  <Sign name="kinds" />
                  <span>
                    {count(r.n, 'attribute')} of {lower(baseName)}
                  </span>
                </button>
              ) : (
                <button key={r.tie} type="button" className="at more" onClick={(e) => act().tie(c, r.tie, e.currentTarget)}>
                  <Sign name="link" />
                  <span>{r.text}</span>
                </button>
              ),
            )}
            <button type="button" className="at add" onClick={(e) => act().add(c, e.currentTarget)}>
              + Attribute
            </button>
          </div>
        )}
        <button type="button" className="port" data-port={c.type} aria-label={`Add to ${lower(look.name)}`} title="Add a type to it, or drag it onto one that exists" onClick={() => act().link(c)}>
          <Sign name="plus" />
        </button>
      </div>
    );
  },
  (a, b) => a.c === b.c && a.on === b.on && a.fresh === b.fresh && a.aim === b.aim && a.held === b.held && a.bad === b.bad && a.field === b.field && a.look.name === b.look.name && a.look.sub === b.look.sub && a.look.hue === b.look.hue,
);

function AreaBox({ a, hue, lit, held, fold, tie }: { a: Area; hue: number; lit: boolean; held: boolean; fold: () => void; tie: (key: string, el: Element) => void }) {
  return (
    <div data-n={a.id} className={`area${a.open ? '' : ' shut'}${lit ? ' lit' : ''}${held ? ' held' : ''}`} style={{ left: a.x, top: a.y, width: a.w, height: a.h, '--h': hue } as React.CSSProperties}>
      <button type="button" data-main aria-expanded={a.open} title={a.open ? `Collapse ${a.name}` : `Expand ${a.name}`} onClick={fold}>
        <Sign name={a.open ? 'minus' : 'plus'} />
        <b>{a.name}</b>
        {!a.open && <small>{count(a.types.length, 'type')}</small>}
      </button>
      {a.open &&
        a.links.map((l) => (
          <button key={l.tie} type="button" className="own" title={`Any type in ${a.name}`} onClick={(e) => tie(l.tie, e.currentTarget)}>
            <Sign name="link" />
            {l.text}
          </button>
        ))}
    </div>
  );
}
