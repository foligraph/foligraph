'use client';
/**
 * The hierarchy at a glance: boxes in boxes, each in what it is a part of.
 * The kinds of a type are in a field of their own in its box.
 * A click chooses a box, a double click goes into it. What is kept once and
 * used in many places is drawn in each.
 */
import { Fragment, memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import { bodyText } from '@/lib/studio/content';
import { SIGNS, type Sign as Became } from '@/lib/studio/compare';
import { refOf, type StudioGraph } from '@/lib/studio/graph';
import { leafHeight, lifeOf, type Item } from '@/lib/studio/life';
import { boxes, type Band, type Box, type Nesting, type Nook } from '@/lib/studio/nest';
import { useGraph } from '@/lib/studio/session';
import { lower } from '@/lib/studio/words';
import { AssetImage } from '../AssetImage';
import { markWhole, Sign, Tile } from './Glyph';
import { Mark, signLabel, useMarks, type Marks } from './Marks';
import type { LensProps } from './Studio';
import { pickedWay, useUi } from './Ui';
import { docOf } from '@/lib/studio/place';

const EDGE = { side: 12, foot: 14 };

export function NestLens({ nesting, way, before }: LensProps & { nesting: Nesting; way: Nook[]; before: string[] }) {
  const g = useGraph();
  const ui = useUi();
  const { chosen, mark, enter, go: lead } = ui;
  const marks = useMarks();
  const body = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = body.current!;
    const measure = () => {
      const next = { w: el.clientWidth - 2 * EDGE.side, h: Math.max(220, el.clientHeight - EDGE.foot) };
      setRoom((r) => (r.w === next.w && r.h === next.h ? r : next));
    };
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, []);

  const drawn = useMemo(() => {
    if (!room.w) return { boxes: [] as Box[], bands: [] as Band[], height: 0 };
    const last = way.at(-1);
    // Something with nothing in it has the sheet to itself.
    if (last && !nesting.kids(way).length) {
      const h = Math.min(room.h, g.look(last.id).picture ? 460 : 260);
      const box: Box = { x: 0, y: 0, w: Math.min(room.w, 720), h, key: 'only', id: last.id, path: way.map((n) => n.id), takes: last.id, holder: way.length > 1 ? nesting.takes(way.at(-2)!) : null, depth: 1, state: 'leaf', kids: [], parent: null, nth: 1, among: 1 };
      return { boxes: [box], bands: [], height: h };
    }
    return boxes(nesting, way, room.w, room.h, (id, w) => leafHeight(g, id, w));
  }, [g, nesting, way, room]);
  const here = way.at(-1)?.id;
  const place = way.map((n) => n.id).join('>');

  // ---------- in a change: what became of it ----------
  /** Of a box that is shut: the ones in it that differ. */
  const within = useMemo(() => {
    const out = new Map<string, Differing[]>();
    if (marks) for (const b of drawn.boxes) if (b.state === 'shut') out.set(b.key, differing(nesting, marks, b));
    return out;
  }, [drawn, marks, nesting]);
  // What is chosen in the list of what changed is gone to, where it is too deep to be seen from here.
  const sought = useRef<string | null>(null);
  useEffect(() => {
    if (!marks || !room.w || sought.current === chosen) return;
    sought.current = chosen;
    if (!chosen || refOf(chosen).kind === 'library' || !nesting.has(chosen) || way.some((n) => n.id === chosen) || drawn.boxes.some((b) => b.id === chosen)) return;
    const to = nesting.way([chosen]);
    for (let deep = 0; deep < to.length; deep++) {
      const over = to.slice(0, deep);
      if (deep === to.length - 1 || boxes(nesting, over, room.w, room.h, (id, w) => leafHeight(g, id, w)).boxes.some((b) => b.id === chosen)) return lead({ path: over.map((n) => n.id) }, { replace: true });
    }
  }, [marks, chosen, nesting, way, drawn, room, g, lead]);

  // ---------- into a box, and out of it ----------
  const zoom = useRef<{ x: number; y: number; k: number } | null>(null);
  const byKeys = useRef(false);
  const into = (b: Box) => {
    if (!b.kids.length) return enter(b.id);
    zoom.current = { x: b.x, y: b.y - body.current!.scrollTop, k: b.w / room.w };
    enter(b.id, [...before, ...b.path]);
  };
  const was = useRef(place);
  useLayoutEffect(() => {
    if (was.current === place) return;
    was.current = place;
    const from = zoom.current;
    zoom.current = null;
    body.current!.scrollTop = 0;
    if (byKeys.current) sheet.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
    byKeys.current = false;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    sheet.current?.animate(
      [
        { transform: from ? `translate(${from.x}px,${from.y}px) scale(${from.k})` : 'translate(3%,2%) scale(0.94)', opacity: from ? 0.4 : 0.2 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 300, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }, [place]);

  // What is chosen elsewhere comes into sight.
  useEffect(() => {
    // What was gone into is all that is seen: there is nothing to look for in it.
    if (chosen === here) return;
    const on = [...(sheet.current?.querySelectorAll<HTMLElement>('.nb.on') ?? [])];
    const box = body.current!.getBoundingClientRect();
    const seen = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return r.top < box.bottom - 30 && r.bottom > box.top + 30;
    };
    if (on.length && !on.some(seen)) on[0]!.scrollIntoView({ block: 'nearest' });
  }, [chosen, here, drawn]);

  const [focus, setFocus] = useState<string | null>(null);
  const tab = drawn.boxes.some((b) => b.key === focus) ? focus : (drawn.boxes.find((b) => b.id === chosen) ?? drawn.boxes[0])?.key;
  const onKey = (e: KeyboardEvent) => {
    const el = (e.target as Element).closest<HTMLElement>('[data-k]');
    const b = el && drawn.boxes.find((x) => x.key === el.dataset.k);
    if (!b || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Backspace') {
      byKeys.current = true;
      return;
    }
    const i = drawn.boxes.indexOf(b);
    const to = (x: Box | undefined) => x && sheet.current!.querySelector<HTMLElement>(`[data-k="${CSS.escape(x.key)}"]`)?.focus();
    const run = (
      {
        ArrowDown: () => to(drawn.boxes[i + 1]),
        ArrowUp: () => to(drawn.boxes[i - 1]),
        ArrowRight: () => b.state === 'open' && to(drawn.boxes.find((x) => x.parent === b.key)),
        ArrowLeft: () => to(drawn.boxes.find((x) => x.key === b.parent)),
        ' ': () => choose(b),
        Enter: () => {
          byKeys.current = b.kids.length > 0;
          into(b);
        },
      } as Record<string, () => void>
    )[e.key];
    if (!run) return;
    e.preventDefault();
    run();
  };

  /** The box that was clicked, of what is drawn more than once: it alone is chosen, the others are marked as the same. */
  const [picked, setPicked] = useState<string | null>(null);
  const choose = (b: Box) => {
    setPicked(b.key);
    pickedWay.current = { id: b.id, doc: docOf(ui.at), way: [...before, ...b.path] };
    mark(b.id);
  };
  const tapped = useRef(false);
  const go = useRef({ pick: (_: Box) => {}, into: (_: Box) => {} });
  go.current = {
    // A finger has no double click: a second tap on what is chosen goes in.
    pick: (b) => (tapped.current && chosen === b.id && b.kids.length ? into(b) : choose(b)),
    into,
  };
  const one = drawn.boxes.some((b) => b.key === picked && b.id === chosen) ? picked : null;
  const pick = useMemo(() => (b: Box) => go.current.pick(b), []);
  const open = useMemo(() => (b: Box) => go.current.into(b), []);

  /** The field of kinds in a box lies on it, and under what is in it. */
  const field = (parent: string | null) => {
    const f = drawn.bands.find((x) => x.parent === parent);
    return (
      f && (
        <div className="kindred" aria-hidden="true" style={{ left: f.x, top: f.y, width: f.w, height: f.h }}>
          {f.w >= 130 && <Sign name="kinds" />}
          <span>{g.groups(f.id).find((x) => x.way === 'kinds')!.label}</span>
        </div>
      )
    );
  };

  return (
    <div className="body" ref={body}>
      <div className="sheet" ref={sheet} style={{ height: drawn.height }} role="tree" aria-label="Nested" onKeyDown={onKey} onPointerDown={(e) => (tapped.current = e.pointerType === 'touch')}>
        {field(null)}
        {drawn.boxes.map((b) => (
          <Fragment key={b.key}>
            <NestBox b={b} g={g} here={here} tab={b.key === tab} on={chosen !== b.id ? false : !one || one === b.key ? 'on' : 'also'} marks={marks} sign={marks?.sign(b.id, b.holder) ?? null} within={within.get(b.key)} bad={!!ui.findings.get(b.id)?.some((f) => f.severity === 'error')} onFocus={setFocus} onPick={pick} onOpen={open} />
            {field(b.key)}
          </Fragment>
        ))}
      </div>
      {!drawn.boxes.length && room.w > 0 && <p className="empty">{ui.at.view && ui.at.level === 'content' ? 'Nothing passes the rules of this view.' : 'Nothing is here yet.'}</p>}
    </div>
  );
}

interface Differing {
  id: string;
  sign: Became;
}
/** What differs in a place, however deep, each one once. */
export function differing(nesting: Nesting, marks: Marks, box: Box): Differing[] {
  const out: Differing[] = [];
  const seen = new Set(box.path);
  const queue: { n: Nook; holder: string | null }[] = box.kids.map((n) => ({ n, holder: box.takes }));
  for (const { n, holder } of queue) {
    if (seen.has(n.id)) continue;
    seen.add(n.id);
    const sign = marks.sign(n.id, holder);
    if (sign) out.push({ id: n.id, sign });
    for (const k of nesting.inside(n)) queue.push({ n: k, holder: nesting.takes(n) });
  }
  return out;
}

/** Small pictures with their names, as many as there is room for. */
function Rail({ items, g, w, h, became }: { items: Item[]; g: StudioGraph; w: number; h: number; became: (id: string) => Became | null }) {
  const cols = Math.max(1, Math.floor((w + 8) / 108));
  const lines = Math.max(1, Math.min(Math.ceil(items.length / cols), Math.floor((h + 8) / 92)));
  const fit = cols * lines;
  const some = items.length > fit ? items.slice(0, Math.max(1, fit - 1)) : items;
  const rest = items.length - some.length;
  const across = Math.min(cols, Math.max(1, some.length + (rest ? 1 : 0)));
  return (
    <span className="live" aria-hidden="true" style={{ gridTemplate: `repeat(${lines}, minmax(0, 118px)) / repeat(${across}, minmax(0, 168px))` }}>
      {some.map((x) => {
        const look = g.look(x.id);
        const sign = became(x.id);
        return (
          <span key={x.id} className={`fig${sign ? ` is-${sign}` : ''}`}>
            <span style={{ '--h': look.hue } as CSSProperties} onLoadCapture={markWhole}>
              <AssetImage name={x.picture}>{look.letters}</AssetImage>
            </span>
            <small>{x.name}</small>
            {sign && <Mark sign={sign} />}
          </span>
        );
      })}
      {rest > 0 && <em>+{rest}</em>}
    </span>
  );
}
/** Names, as many whole lines of them as there is room for. */
const Names = ({ list, signs, kinds, h }: { list: string[]; signs?: (Became | null)[]; kinds?: boolean[]; h: number }) => (
  <span className="live names" aria-hidden="true" style={{ height: Math.floor((h + 5) / 29) * 29 - 5 }}>
    {list.slice(0, 24).map((x, i) => (
      <span key={i} className={signs?.[i] ? `is-${signs[i]}` : undefined} data-kind={kinds?.[i] || undefined}>
        {x}
      </span>
    ))}
  </span>
);

const NestBox = memo(function NestBox({ b, g, here, tab, on, marks, sign, within, bad, onFocus, onPick, onOpen }: { b: Box; g: StudioGraph; here: string | undefined; tab: boolean; on: 'on' | 'also' | false; marks: Marks | null; sign: Became | null; within: Differing[] | undefined; bad: boolean; onFocus: (key: string) => void; onPick: (b: Box) => void; onOpen: (b: Box) => void }) {
  const look = g.look(b.id);
  const ref = refOf(b.id);
  const entry = ref.kind === 'entry';
  const places = entry ? g.wholes(b.id).length : 0;
  const limits = entry ? g.conditions(b.id).map((c) => c.text) : [];
  const n = b.kids.length;
  const leaf = b.state === 'leaf';
  const shut = b.state === 'shut';
  const roomy = leaf && b.h >= 48;
  const shot = !!look.picture && b.w >= 104 && b.h >= 108 && b.state !== 'open';
  // A box with room to spare says what is in the node: its first words, or what it points at.
  const text = roomy && !shot && b.w >= 110 ? (entry ? bodyText(g.entry(b.id)!) : ref.kind === 'type' ? (g.mm.types[ref.name]!.description ?? '') : '') : '';
  const lines = text ? Math.floor((b.h - 58) / 19) : 0;
  const life = roomy && !shot && lines < 1 && b.w >= 110 && b.h >= 80 ? lifeOf(g, b.id) : null;
  const inner = shut && !shot && b.h >= 112 && b.w >= 150 ? b.kids.map((k) => ({ id: k.id, name: g.look(k.id).name, picture: g.look(k.id).picture })) : [];
  const pictured = inner.some((k) => k.picture);
  const cells = shut && !shot && !pictured && b.h >= 52;
  // What belongs to the layout, so to other pages too, stays back; the place of the page is the sheet that lies on it.
  const frame = b.path.findIndex((p) => p !== here && refOf(p).kind === 'entry' && g.look(p).glyph === 'frame');
  const back = frame >= 0 && !b.path.slice(frame).some((p) => g.slot(p));
  const what = ref.kind === 'library' || b.group ? '' : look.sub;
  const changed = within?.length ? SIGNS.map((s) => ({ s, n: within.filter((x) => x.sign === s).length })).filter((x) => x.n) : [];
  const says = [sign && signLabel(sign), b.kindOf && `A kind of ${lower(g.look(b.kindOf).name)}`, what, ...changed.map((x) => `${x.n} ${x.s} inside`), n ? `${n} inside` : '', limits.length ? `Only ${limits.map(lower).join(', ')}` : '', places > 1 ? `Shared by ${places}: a change shows in each` : ''].filter(Boolean);

  const kindred = (k: Nook) => ref.kind === 'type' && !k.again && k.id.startsWith('type:') && g.mm.types[k.id.slice(5)]?.extends === ref.name;
  const became = (id: string) => marks?.sign(id, b.takes) ?? null;
  let inside: ReactNode = null;
  if (within?.length && !shot && b.h >= 72 && b.w >= 130) inside = <Names list={within.map((x) => g.look(x.id).name)} signs={within.map((x) => x.sign)} h={b.h - 48} />;
  else if (lines > 0)
    inside = (
      <span className="words" aria-hidden="true" style={{ WebkitLineClamp: lines }}>
        {text}
      </span>
    );
  else if (life?.items.length && b.h >= 124) inside = <Rail items={life.items} became={became} g={g} w={b.w - 22} h={b.h - 60} />;
  else if (life && (life.words.length || life.items.length)) inside = <Names list={life.words.length ? life.words : life.items.map((x) => x.name)} signs={life.words.length ? undefined : life.items.map((x) => became(x.id))} h={b.h - 60} />;
  else if (pictured) inside = <Rail items={[...inner.filter((k) => k.picture), ...inner.filter((k) => !k.picture)]} became={became} g={g} w={b.w - 22} h={b.h - 46} />;
  else if (cells && b.h >= 76 && b.w >= 130) inside = <Names list={b.kids.map((k) => g.look(k.id).name)} kinds={b.kids.map(kindred)} h={b.h - 48} />;
  else if (cells) {
    inside = (
      <span className="cells" aria-hidden="true" style={{ height: Math.floor((b.h - 38) / 14) * 14 - 4 }}>
        {b.kids.slice(0, 120).map((k, i) => (
          <i key={i} style={{ '--h': g.look(k.id).hue } as CSSProperties} />
        ))}
      </span>
    );
  }
  const cls = [b.state, (roomy || shot) && 'roomy', shot && 'photo', entry && g.slot(b.id) && 'place', back && 'shared', entry && look.glyph === 'frame' && b.id !== here && 'd0', b.group && 'group', marks && (sign ? `is-${sign}` : 'calm'), on].filter(Boolean).join(' ');
  return (
    <button
      type="button"
      role="treeitem"
      className={`nb ${cls}`}
      aria-level={b.depth}
      aria-posinset={b.nth}
      aria-setsize={b.among}
      aria-expanded={n ? b.state === 'open' : undefined}
      aria-selected={on === 'on'}
      title={[look.name, ...says].join('\n')}
      tabIndex={tab ? 0 : -1}
      data-k={b.key}
      data-n={b.id}
      style={{ left: b.x, top: b.y, width: b.w, height: b.h }}
      onFocus={() => onFocus(b.key)}
      onClick={() => onPick(b)}
      onDoubleClick={() => onOpen(b)}
    >
      {/* Its name, said as a whole; what the box shows is hidden from assistive technology, so the name holds all of it
          and the visible name is the start of it (WCAG 2.5.3 Label in Name). */}
      <span className="sr-only">{[look.name, ...says, bad ? 'Has an error' : ''].filter(Boolean).join(', ')}</span>
      {shot && (
        <span className="shot" aria-hidden="true" onLoadCapture={markWhole}>
          <AssetImage name={look.picture} />
        </span>
      )}
      <span className="nh" aria-hidden="true">
        {b.w >= 130 && !shot && !b.group && <Tile look={look} />}
        <span className="nn">
          <b>{look.name}</b>
          {(roomy || shot || (!leaf && b.w >= 240)) && what && <small>{what}</small>}
        </span>
        {bad && (
          <span className="warn">
            <Sign name="alert" />
          </span>
        )}
        {limits.length > 0 && b.w >= 110 && <Sign name="eye" />}
        {places > 1 && b.w >= 120 && <i>×{places}</i>}
        {changed.length > 0 && (sign ? b.w >= 200 : true) ? b.w >= 110 && changed.map((x) => <Mark key={x.s} sign={x.s} n={x.n} />) : shut && (!cells || (b.h >= 76 && b.w >= 130)) && <i>{n}</i>}
        {sign && <Mark sign={sign} />}
      </span>
      {inside}
    </button>
  );
});
