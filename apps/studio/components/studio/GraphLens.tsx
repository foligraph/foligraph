'use client';
/**
 * A typical graph: nodes, the larger the more is tied to them, and a line
 * between any two that are tied. An open entry is a box with its name as the
 * head: what is in it alone stands inside, and folds into it. It comes to rest by itself, is moved
 * over and made larger or smaller, and a node stays where it is put.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { across, Arrangement, middle, type Area, type Kept, type Spot } from '@/lib/studio/cola';
import type { NodeLook } from '@/lib/studio/graph';
import { namesAfar, netOf, type Tied } from '@/lib/studio/net';
import { useGraph } from '@/lib/studio/session';
import { count, lower } from '@/lib/studio/words';
import { AssetImage } from '../AssetImage';
import { IconButton } from '../Frame';
import { Sign } from './Glyph';
import type { Sign as Became } from '@/lib/studio/compare';
import { Mark, markClass, useMarks } from './Marks';
import type { LensProps } from './Studio';
import { useUi } from './Ui';
import { useSheet, type Sight } from './useSheet';

/** Seen from this far, names are written as large as from near, and only where they have room. */
const FAR = 0.72;

/** As each document was left: where its nodes stood, what was folded, and what was seen of it. */
const left = new Map<string, Kept & { sight: Sight | null; open: Record<string, boolean> }>();

export default function GraphLens({ doc, ids }: LensProps) {
  const g = useGraph();
  const ui = useUi();
  const marks = useMarks();
  /** What was opened or folded by hand. */
  const [open, setOpen] = useState(() => left.get(doc)?.open ?? {});
  const net = useMemo(() => netOf(g, doc, ids, undefined, (id) => !!marks?.sign(id), open), [g, ids, doc, marks, open]);
  const [round, setRound] = useState(0);
  const [over, setOver] = useState<string | null>(null);

  const nodes = useRef(new Map<string, HTMLElement>());
  const lines = useRef(new Map<string, SVGGElement>());
  /** The areas, and the counts of what is folded. */
  const rings = useRef(new Map<string, HTMLElement>());
  const counts = useRef(new Map<string, HTMLElement>());

  const room = useRef({ width: 900, height: 700 });
  /** The arrangement drawn last, and the round it was made in. */
  const last = useRef<{ arr: Arrangement; round: number } | null>(null);
  const arr = useMemo(() => {
    const kept = last.current ? (last.current.round === round ? last.current.arr.kept : undefined) : left.get(doc);
    return new Arrangement(net, (id) => g.look(id).name, room.current, kept);
  }, [net, round]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- drawing, without React: up to sixty times a second ----------
  const naming = useRef(0);
  /** How far the lines and the names are drawn for. */
  const drawn = useRef(0);
  const names = useCallback(() => {
    if (naming.current) return;
    naming.current = window.setTimeout(() => {
      naming.current = 0;
      const { k } = sight.current;
      if (k !== drawn.current) sheet.current!.style.setProperty('--k', String((drawn.current = k)));
      const shown =
        k < FAR &&
        namesAfar(net, (id) => {
          const s = arr.spots.get(id)!;
          return { x: across(s) * k, y: middle(s) * k, r: s.r * k, beside: s.head, width: g.look(id).name.length * 6.2 + 10, height: 16 };
        });
      for (const [id, el] of nodes.current) el.toggleAttribute('data-named', !shown || shown.has(id));
    }, 160);
  }, [arr, net, g]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => clearTimeout(naming.current), []);

  // ---------- the sheet ----------
  const view = useSheet({
    first: left.get(doc)?.sight ?? null,
    bounds: () => {
      const rooms = [...arr.areas().values(), ...[...arr.spots.values()].map((s) => ({ x: s.x - s.width / 2, y: s.y - s.height / 2, w: s.width, h: s.height }))];
      if (!rooms.length) return null;
      return { x1: Math.min(...rooms.map((r) => r.x)), x2: Math.max(...rooms.map((r) => r.x + r.w)), y1: Math.min(...rooms.map((r) => r.y)), y2: Math.max(...rooms.map((r) => r.y + r.h)) };
    },
    onSight: ({ k }) => {
      const el = sheet.current!;
      // All that is drawn depends on it: while it changes little by little, only now and then.
      if (Math.abs(k / drawn.current - 1) > 0.04) el.style.setProperty('--k', String((drawn.current = k)));
      el.classList.toggle('far', k < FAR);
      names();
    },
    take: (e, at) => {
      const id = idOf(e);
      const p = id ? arr.spots.get(id) : null;
      if (!id || !p) return null;
      const [dx, dy] = [p.x - at.x, p.y - at.y];
      return {
        move: (to) => {
          setOver(null);
          arr.drag(id, to.x + dx, to.y + dy);
        },
      };
    },
  });
  const { body, sheet, sight, held, look, fit, zoom } = view;
  const paint = useCallback(() => {
    for (const [id, el] of nodes.current) {
      const s = arr.spots.get(id);
      if (s) el.style.transform = `translate(${s.x - s.width / 2}px, ${s.y - s.height / 2}px)`;
    }
    for (const [id, el] of counts.current) {
      const s = arr.spots.get(id);
      if (s) el.style.transform = countAt(s);
    }
    const areas = arr.areas();
    for (const [id, r] of areas) {
      const el = rings.current.get(id);
      if (el) around(el, r);
    }
    for (const l of net.lines) {
      const el = lines.current.get(keyOf(l));
      const [a, b] = [arr.spots.get(l.from), arr.spots.get(l.to)];
      if (el && a && b) draw(el, a, b, areas);
    }
    if (!held.current) fit();
    else names();
  }, [arr, net, fit, names, held]);

  useLayoutEffect(() => {
    last.current = { arr, round };
    room.current = { width: body.current!.clientWidth || 900, height: body.current!.clientHeight || 700 };
    if (held.current) look(held.current);
    paint();
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    arr.settle(still ? () => view.busy() && paint() : paint, paint);
    return () => {
      arr.stop();
      left.set(doc, { ...arr.kept, sight: held.current, open });
    };
  }, [arr, paint, look, doc, round]); // eslint-disable-line react-hooks/exhaustive-deps
  const bring = (id: string) => {
    const p = arr.spots.get(id);
    if (p) view.bring(p);
  };
  const sel = ui.chosen && arr.spots.has(ui.chosen) ? ui.chosen : null;
  useEffect(() => {
    if (sel && held.current) bring(sel);
  }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------- folding ----------
  // What is chosen anywhere is drawn: what it is folded into is opened.
  useEffect(() => {
    const id = ui.chosen;
    if (!id || arr.spots.has(id) || !net.holder.has(id)) return;
    const into: Record<string, boolean> = {};
    for (let h = net.holder.get(id); h; h = net.holder.get(h)) into[h] = true;
    setOpen((was) => ({ ...was, ...into }));
  }, [ui.chosen]); // eslint-disable-line react-hooks/exhaustive-deps
  const fold = (id: string, to: boolean) => {
    // What was chosen goes into it: then it is the chosen one.
    if (!to) for (let h = sel && net.holder.get(sel); h; h = net.holder.get(h)) if (h === id) ui.mark(id);
    setOpen((was) => ({ ...was, [id]: to }));
  };
  const foldAll = (to: boolean) => {
    const all = [...new Set(net.holder.values())].filter((id) => to || id !== doc);
    let top = sel;
    if (!to) for (let h = sel && net.holder.get(sel); h; h = net.holder.get(h)) if (h !== doc) top = h;
    if (top !== sel) ui.mark(top);
    held.current = null;
    // So much changes that it is arranged anew.
    setRound((n) => n + 1);
    setOpen(Object.fromEntries(all.map((id) => [id, to])));
  };

  // ---------- by keys: to the nearest one in that direction ----------
  const key = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === '+' || e.key === '=') return zoom(1.25);
    if (e.key === '-') return zoom(0.8);
    if (e.key === '0') return view.all();
    const id = idOf(e);
    const dir = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (id && e.key === 'Enter') {
      e.preventDefault();
      return ui.enter(id);
    }
    if (id && e.key === ' ' && (net.areas.has(id) || net.folded.has(id))) {
      e.preventDefault();
      return fold(id, net.folded.has(id));
    }
    if (!id || !dir) return;
    e.preventDefault();
    const from = arr.spots.get(id)!;
    let best: { id: string; far: number } | null = null;
    for (const s of arr.spots.values()) {
      const [x, y] = [s.x - from.x, s.y - from.y];
      const along = x * dir[0] + y * dir[1];
      const aside = Math.abs(x * dir[1]) + Math.abs(y * dir[0]);
      if (along > 4 && aside <= along * 1.5 && (!best || along + 2 * aside < best.far)) best = { id: s.id, far: along + 2 * aside };
    }
    if (!best) return;
    nodes.current.get(best.id)?.focus({ preventScroll: true });
    ui.mark(best.id);
    bring(best.id);
  };

  // ---------- what stands out ----------
  const lit = over ?? sel;
  /** What is tied to it, and what ties them. */
  const near = useMemo(() => new Map(lit ? net.lines.flatMap((l) => (l.from === lit ? [[l.to, lower(l.label)]] : l.to === lit ? [[l.from, lower(l.label)]] : []) as [string, string][]) : []), [lit, net]);
  const tab = sel ?? net.ids[0];
  const put = useCallback((id: string, el: HTMLElement | null) => void (el ? nodes.current.set(id, el) : nodes.current.delete(id)), []);

  return (
    <div
      ref={body}
      className="body net"
      {...view.on}
      onPointerOver={(e) => !view.busy() && setOver(idOf(e))}
      onPointerLeave={() => setOver(null)}
      onKeyDown={key}
      // The browser may scroll to what takes the focus: the sheet is moved instead.
      onScroll={(e) => e.currentTarget.scrollTo(0, 0)}
      onClickCapture={(e) => {
        if (view.dragged()) e.stopPropagation();
      }}
      onClick={(e) => {
        const el = e.target as Element;
        if (el.closest('.tools')) return;
        const id = el.closest<HTMLElement>('[data-fold]')?.dataset.fold;
        if (id) return fold(id, net.folded.has(id));
        ui.mark(idOf(e));
      }}
      onDoubleClick={(e) => {
        const id = idOf(e);
        if (id) ui.enter(id);
      }}
    >
      <div ref={sheet} className={`sheet${over ? ' focus' : ''}`}>
        {[...net.areas.keys()].map((id) => (
          <div key={id} ref={keep(rings.current, id)} className={`ring${id === lit ? ' lit' : ''}`} style={{ '--h': g.look(id).hue } as React.CSSProperties}>
            <button type="button" data-fold={id} tabIndex={-1} aria-expanded aria-label={`Collapse ${g.look(id).name}`} title={`Collapse ${g.look(id).name}`}>
              <Sign name="minus" />
            </button>
          </div>
        ))}
        <svg aria-hidden="true">
          <defs>
            {['tip', 'tip-lit', 'tip-added', 'tip-removed'].map((id) => (
              <marker key={id} id={id} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto">
                <path d="M1 1l6 3-6 3z" />
              </marker>
            ))}
          </defs>
          {net.lines.map((l) => (
            <Line key={keyOf(l)} l={l} within={net.holder.get(l.to) === l.from && net.areas.has(l.from)} on={l.from === lit || l.to === lit} sign={marks?.tie(l.from, l.to) ?? null} kept={lines.current} at={arr} />
          ))}
        </svg>
        {net.ids.map((id) => {
          const s = arr.spots.get(id)!;
          const sign = marks?.sign(id) ?? null;
          const cls = `n${s.head ? ' boxed' : ''}${id === sel ? ' on' : ''}${(marks ? sign : net.inside.has(id)) ? '' : ' dim'}${id === lit || near.has(id) ? ' lit' : ''}${net.folded.has(id) ? ' shut' : ''}${markClass(marks, sign)}`;
          return <Node key={id} id={id} look={g.look(id)} cls={cls} sign={sign} tie={near.get(id)} r={s.r} width={s.width} tab={id === tab} put={put} />;
        })}
        {[...net.folded].map(([id, n]) => (
          <button key={id} ref={keep(counts.current, id)} type="button" className={`cnt${over && id !== lit && !near.has(id) ? ' dim' : ''}`} data-fold={id} tabIndex={-1} aria-expanded={false} aria-label={`Expand ${g.look(id).name}`} title={`Expand ${g.look(id).name}: ${count(n, 'part')}`}>
            +{n}
          </button>
        ))}
      </div>
      {!net.ids.length && <p className="pad note">Nothing to draw.</p>}
      <div className="tools" role="group" aria-label="The graph">
        {net.left > 0 && (
          <button type="button" className="chip" onClick={() => ui.go({ lens: 'table' })}>
            {net.left} more in the table
          </button>
        )}
        {[...net.areas.keys()].some((id) => id !== doc) && (
          <button type="button" className="chip" onClick={() => foldAll(false)}>
            Collapse all
          </button>
        )}
        {net.folded.size > 0 && (
          <button type="button" className="chip" onClick={() => foldAll(true)}>
            Expand all
          </button>
        )}
        <IconButton name="plus" label="Larger (+)" onClick={() => zoom(1.25)} />
        <IconButton name="minus" label="Smaller (−)" onClick={() => zoom(0.8)} />
        <IconButton name="fit" label="All of it (0)" onClick={view.all} />
        <IconButton
          name="again"
          label="Arrange it again"
          onClick={() => {
            held.current = null;
            setRound((n) => n + 1);
          }}
        />
      </div>
    </div>
  );
}

const idOf = (e: { target: EventTarget }) => (e.target as Element).closest<HTMLElement>('[data-n]')?.dataset.n ?? null;
/** Keeps what is drawn by its id, as long as it is. */
const keep = (map: Map<string, HTMLElement>, id: string) => (el: HTMLElement | null) => void (el ? map.set(id, el) : map.delete(id));
/** At the lower right of its disc. */
const countAt = (s: Spot) => `translate(${s.x + s.r * 0.62}px, ${middle(s) + s.r * 0.62}px) translate(-50%, -50%)`;
function around(el: HTMLElement, r: Area) {
  el.style.transform = `translate(${r.x}px, ${r.y}px)`;
  el.style.width = `${r.w}px`;
  el.style.height = `${r.h}px`;
}

const keyOf = (l: Tied) => `${l.from}|${l.to}`;

/** From the edge of one to the edge of the other: of a disc, or of the box that an open one is; what is in that box is tied to its head. */
function draw(el: SVGGElement, a: Spot, b: Spot, areas: Map<string, Area>) {
  const boxOf = (s: Spot, other: Spot): Area | null => {
    const r = s.head && areas.get(s.id);
    if (!r) return null;
    const within = other.x > r.x && other.x < r.x + r.w && other.y > r.y && other.y < r.y + r.h;
    return within ? { x: s.x - s.width / 2, y: s.y - s.height / 2, w: s.width, h: s.height } : r;
  };
  const [p, q] = [boxOf(a, b), boxOf(b, a)];
  const [ax, ay] = p ? [p.x + p.w / 2, p.y + p.h / 2] : [a.x, middle(a)];
  const [bx, by] = q ? [q.x + q.w / 2, q.y + q.h / 2] : [b.x, middle(b)];
  const [dx, dy] = [bx - ax, by - ay];
  const far = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / far, dy / far];
  /** How far its edge is from its middle, in the direction of the line. */
  const edge = (r: Area | null, s: Spot) => (r ? Math.min(r.w / 2 / Math.max(Math.abs(ux), 1e-6), r.h / 2 / Math.max(Math.abs(uy), 1e-6)) : s.r);
  const [from, to] = [edge(p, a) + 2, edge(q, b) + 3];
  const [x1, y1, x2, y2] = [ax + ux * from, ay + uy * from, bx - ux * to, by - uy * to];
  (el.firstChild as SVGPathElement).setAttribute('d', `M${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}`);
}

const Line = memo(function Line({ l, within, on, sign, kept, at }: { l: Tied; within: boolean; on: boolean; sign: Became | null; kept: Map<string, SVGGElement>; at: Arrangement }) {
  const ref = useRef<SVGGElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    kept.set(keyOf(l), el);
    const [a, b] = [at.spots.get(l.from), at.spots.get(l.to)];
    if (a && b) draw(el, a, b, at.areas());
    return () => void kept.delete(keyOf(l));
  }, [l, kept, at]);
  return (
    <g ref={ref} className={`${within ? 'within ' : ''}${l.part ? 'part' : l.base ? 'base' : 'tie'}${on ? ' lit' : ''}${sign ? ` is-${sign}` : ''}`}>
      <path markerEnd={`url(#${sign && sign !== 'changed' ? `tip-${sign}` : on ? 'tip-lit' : 'tip'})`} />
    </g>
  );
});

const Node = memo(function Node({ id, look, cls, sign, tie, r, width, tab, put }: { id: string; look: NodeLook; cls: string; sign: Became | null; tie: string | undefined; r: number; width: number; tab: boolean; put: (id: string, el: HTMLElement | null) => void }) {
  const kind = look.glyph ? <Sign name={look.glyph} /> : <b>{look.letters}</b>;
  return (
    <button ref={(el) => put(id, el)} type="button" data-n={id} tabIndex={tab ? 0 : -1} aria-current={cls.includes(' on') || undefined} title={`${look.name}\n${look.sub}`} className={cls} style={{ '--h': look.hue, '--r': `${r}px`, width } as React.CSSProperties}>
      <span className="disc" aria-hidden="true">
        {look.picture ? <AssetImage name={look.picture}>{kind}</AssetImage> : kind}
      </span>
      {sign && <Mark sign={sign} />}
      <span className="nm">{look.name}</span>
      {tie && <small>{tie}</small>}
    </button>
  );
});
