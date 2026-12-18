'use client';
/**
 * A sheet larger than the window it is seen through: moved by scrolling or
 * dragging, made larger or smaller by pinching, scrolling with Ctrl or Cmd,
 * or a key. What lies on it may be dragged too. It is drawn without React:
 * it moves up to sixty times a second.
 */
import { useCallback, useEffect, useRef, type PointerEvent } from 'react';

export interface Sight {
  k: number;
  x: number;
  y: number;
}
interface Spot {
  x: number;
  y: number;
}
/** Something taken by the pointer: it is told where the pointer is on the sheet, once it has moved. */
export interface Taken {
  move: (at: Spot, e: PointerEvent) => void;
  drop?: (at: Spot, e: PointerEvent) => void;
}
const [SMALLEST, LARGEST] = [0.08, 2.5];

export function useSheet({
  first,
  bounds,
  largest = 1.1,
  smallest = SMALLEST,
  onSight,
  take,
}: {
  /** As it was left; null: all of it is kept in sight until it is moved by hand. */
  first: Sight | null;
  /** What has to be in sight for all of it to be. */
  bounds: () => { x1: number; x2: number; y1: number; y2: number } | null;
  /** How large it is made at most to be all in sight. */
  largest?: number;
  /**
   * How small it is made at least when it is fitted to the window on its own (at first, and when the window
   * changes): what does not fit then starts at the top left, and is reached by moving it. "All of it" goes
   * below that when asked.
   */
  smallest?: number;
  onSight?: (s: Sight) => void;
  /** What is under the pointer and goes with it; null: the sheet does; false: nothing happens. */
  take: (e: PointerEvent, at: Spot) => Taken | null | false;
}) {
  const body = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const held = useRef<Sight | null>(first);
  const sight = useRef<Sight>({ k: 1, x: 0, y: 0 });
  /** What it is drawn with now, for what is called later. */
  const now = useRef({ bounds, largest, smallest, onSight, take });
  now.current = { bounds, largest, smallest, onSight, take };

  const look = useCallback((to: Sight) => {
    sight.current = to;
    if (sheet.current) sheet.current.style.transform = `translate(${to.x}px, ${to.y}px) scale(${to.k})`;
    now.current.onSight?.(to);
  }, []);
  /** Fitted to the window; `whole`: all of it, however small it gets. */
  const fitTo = useCallback(
    (whole: boolean) => {
      const b = now.current.bounds();
      const [w, h] = [body.current?.clientWidth, body.current?.clientHeight];
      if (!b || !w || !h) return;
      const k = Math.max(SMALLEST, Math.min(now.current.largest, (w - 32) / (b.x2 - b.x1), (h - 32) / (b.y2 - b.y1)));
      const least = whole ? SMALLEST : Math.max(SMALLEST, now.current.smallest);
      if (k >= least) return look({ k, x: w / 2 - ((b.x1 + b.x2) / 2) * k, y: h / 2 - ((b.y1 + b.y2) / 2) * k });
      // Too large to be all in sight at the smallest it may be: it starts at the top left, centred where it is narrower.
      const x = (b.x2 - b.x1) * least <= w - 32 ? w / 2 - ((b.x1 + b.x2) / 2) * least : 16 - b.x1 * least;
      const y = (b.y2 - b.y1) * least <= h - 32 ? h / 2 - ((b.y1 + b.y2) / 2) * least : 16 - b.y1 * least;
      look({ k: least, x, y });
    },
    [look],
  );
  const fit = useCallback(() => fitTo(false), [fitTo]);
  /** All of it in sight again, and kept so. */
  const all = useCallback(() => {
    held.current = null;
    fitTo(true);
  }, [fitTo]);
  const move = useCallback((to: Sight) => look((held.current = to)), [look]);
  /** Larger or smaller, with one point staying where it is. */
  const zoom = useCallback(
    (by: number, at?: Spot) => {
      const r = body.current!.getBoundingClientRect();
      const [px, py] = at ? [at.x - r.left, at.y - r.top] : [r.width / 2, r.height / 2];
      const s = sight.current;
      const k = Math.max(SMALLEST, Math.min(LARGEST, s.k * by));
      move({ k, x: px - ((px - s.x) * k) / s.k, y: py - ((py - s.y) * k) / s.k });
    },
    [move],
  );
  /** A part of the sheet into sight, when it is not. */
  const bring = useCallback(
    (p: { x: number; y: number; w?: number; h?: number }) => {
      const s = sight.current;
      const [w, h] = [body.current!.clientWidth, body.current!.clientHeight];
      const [x, y] = [p.x * s.k + s.x, p.y * s.k + s.y];
      const [x2, y2] = [x + (p.w ?? 0) * s.k, y + (p.h ?? 0) * s.k];
      if (x < 40 || y < 40 || x2 > w - 40 || y2 > h - 40) move({ ...s, x: s.x + w / 2 - (x + x2) / 2, y: s.y + h / 2 - (y + y2) / 2 });
    },
    [move],
  );
  const toSheet = useCallback((e: { clientX: number; clientY: number }): Spot => {
    const r = body.current!.getBoundingClientRect();
    const s = sight.current;
    return { x: (e.clientX - r.left - s.x) / s.k, y: (e.clientY - r.top - s.y) / s.k };
  }, []);

  useEffect(() => {
    const el = body.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const lines = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey || e.metaKey) return zoom(Math.exp((-e.deltaY * lines) / 160), { x: e.clientX, y: e.clientY });
      const s = sight.current;
      move({ ...s, x: s.x - e.deltaX * lines, y: s.y - e.deltaY * lines });
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [move, zoom]);
  useEffect(() => {
    const seen = new ResizeObserver(() => !held.current && fit());
    seen.observe(body.current!);
    return () => seen.disconnect();
  }, [fit]);

  // ---------- by pointer ----------
  const points = useRef(new Map<number, Spot>());
  const taken = useRef<{ it: Taken | null; x: number; y: number } | null>(null);
  const dragging = useRef(false);
  const onPointerDown = (e: PointerEvent) => {
    dragging.current = false;
    if (e.button || (e.target as Element).closest('.tools')) return;
    const it = now.current.take(e, toSheet(e));
    if (it === false) return;
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    taken.current = points.current.size > 1 ? null : { it, x: e.clientX, y: e.clientY };
  };
  const onPointerMove = (e: PointerEvent) => {
    const was = points.current.get(e.pointerId);
    if (!was) return;
    const to = { x: e.clientX, y: e.clientY };
    if (points.current.size > 1) {
      // Two fingers: apart is larger.
      const other = [...points.current].find(([id]) => id !== e.pointerId)![1];
      const apart = (a: Spot) => Math.hypot(a.x - other.x, a.y - other.y) || 1;
      zoom(apart(to) / apart(was), { x: (to.x + other.x) / 2, y: (to.y + other.y) / 2 });
      points.current.set(e.pointerId, to);
      dragging.current = true;
      return;
    }
    points.current.set(e.pointerId, to);
    const t = taken.current;
    if (!t) return;
    if (!dragging.current) {
      if (Math.hypot(to.x - t.x, to.y - t.y) < 4) return;
      dragging.current = true;
      // Only now: a pointer held from the start would take the click from what is under it.
      body.current!.setPointerCapture(e.pointerId);
    }
    if (t.it) {
      // Once something is dragged, the rest does not move away under the pointer.
      held.current ??= sight.current;
      t.it.move(toSheet(e), e);
    } else {
      const s = sight.current;
      move({ ...s, x: s.x + to.x - was.x, y: s.y + to.y - was.y });
    }
  };
  const end = (e: PointerEvent, dropped: boolean) => {
    const t = taken.current;
    points.current.delete(e.pointerId);
    taken.current = null;
    if (t?.it?.drop && dragging.current) t.it.drop(dropped ? toSheet(e) : { x: NaN, y: NaN }, e);
  };
  return {
    body,
    sheet,
    sight,
    held,
    look,
    fit,
    all,
    zoom,
    bring,
    toSheet,
    /** Whether the click that comes now ends a drag, and is none. */
    dragged: () => dragging.current && !(dragging.current = false),
    /** Whether something is held by the pointer now. */
    busy: () => points.current.size > 0,
    on: { onPointerDown, onPointerMove, onPointerUp: (e: PointerEvent) => end(e, true), onPointerCancel: (e: PointerEvent) => end(e, false) },
  };
}
