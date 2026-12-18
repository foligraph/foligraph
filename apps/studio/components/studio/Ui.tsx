'use client';
/**
 * What is shown and how it is laid out: the address (the document, the ways
 * it is seen, what is chosen), the parts around it that fold away, and the
 * one popover for choosing and adding.
 */
import { createContext, Suspense, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { typeGroups, type Finding } from '@foligraph/core';
import { FIRST, findingHref, hrefOf, parseAddress, START, type Address, type Modes } from '@/lib/studio/address';
import { useOpenChange, type OpenChange } from '@/lib/studio/change';
import { isOf, SIGNS, tally } from '@/lib/studio/compare';
import { fold, FRAME, readFrame, type Frame, type Part } from '@/lib/studio/frame';
import { refOf, typeNode } from '@/lib/studio/graph';
import { actOf, docOf, firstLens, homeOf, idsIn, isRoot, kidsOf, leadTo, placeOf, viewNode, viewOf, type Act } from '@/lib/studio/place';
import type { StepAt } from '@/lib/studio/views';
import { useStudio } from '@/lib/studio/session';
import { useWorkspace } from '@/lib/workspace';

/** Where a popover is opened: under what opened it, or beside it when its right edge is said. */
export type Anchor = { left: number; top: number; bottom: number; right?: number };
export const anchorOf = (el: Element): Anchor => {
  const r = el.getBoundingClientRect();
  return { left: r.left, top: r.top, bottom: r.bottom };
};
/**
 * Where something drawn more than once was chosen: the way down to the box
 * that was clicked, in the document that was open. A change asks by it what
 * it is a part of there.
 */
export const pickedWay: { current: { id: string; doc: string; way: string[] } | null } = { current: null };
export const besideOf = (r: { left: number; top: number; right: number; bottom: number }): Anchor => ({ left: r.left, top: r.top, bottom: r.bottom, right: r.right });

export interface Ui {
  at: Address;
  /** To another document in the way of seeing that was last chosen, whatever `to` says of it, unless it is chosen with it. */
  go: (to: Partial<Address>, how?: { replace?: boolean; chosen?: boolean }) => void;
  /** Opens a document as it was left: how far in, what was chosen. The way of seeing stays. */
  show: (doc: Partial<Address>) => void;
  /** Goes to a node anywhere: opens the document it is in and chooses it there. */
  open: (id: string, how?: { chain?: string[]; alone?: boolean }) => void;
  /** Chooses a node in the document that is open. */
  mark: (id: string | null) => void;
  /** Goes to a type on the graph of the model, where it is edited. */
  build: (type: string) => void;
  /** Goes into a node; into one with nothing in it: to its name, in the details. */
  enter: (id: string, way?: string[]) => void;
  /** The change that is open as the document, with what differs in it; null: the document is not a change. */
  change: OpenChange | null;
  /** What the details are of: an entry, a type, "view:games", …; null: nothing. */
  chosen: string | null;
  frame: Frame;
  setFrame: (change: (f: Frame) => Frame) => void;
  /** One of the places at the left edge; the one that is open folds its list away. */
  act: (to: Act) => void;
  /** Goes to where a finding is put right. */
  fix: (f: Finding) => void;
  /** The field to be taken up for editing in the details: one a finding was about, or the name. */
  fixing: string | null;
  setFixing: (field: string | null) => void;
  /** Opens a popover at an element; null closes it. */
  pop: (anchor: Anchor | null, content?: ReactNode, opts?: { palette?: boolean; label?: string }) => void;
  /** A node just made: its name is taken up for editing. */
  fresh: string | null;
  setFresh: (id: string | null) => void;
  /** The step of the open view whose entries alone are listed; null: all of them. */
  step: StepAt | null;
  setStep: (at: StepAt | null) => void;
  /** What the checks say of an entry, a type ("type:Page") or a view ("view:games"). */
  findings: Map<string, Finding[]>;
}

export const UiContext = createContext<Ui | null>(null);
export function useUi(): Ui {
  const u = useContext(UiContext);
  if (!u) throw new Error('useUi outside UiProvider');
  return u;
}

/** The address is in the query, so what reads it waits for the browser. */
export function UiProvider({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  return (
    <Suspense fallback={fallback}>
      <Provider>{children}</Provider>
    </Suspense>
  );
}

/** Stands for the name in `fixing`, whatever field keeps it. */
export const NAME = '*name';
/** The section of the details a group of links has. */
export const linksSection = (key: string) => `links:${key}`;

const KEPT = 'foligraph-studio-frame';
/** On a small screen the list and the details lie over the document, and are closed at first. */
export const isNarrow = () => typeof window !== 'undefined' && window.innerWidth <= 760;
const firstFrame = (): Frame => {
  let text: string | null = null;
  try {
    text = localStorage.getItem(KEPT);
  } catch {
    /* no storage: as it is first opened */
  }
  const f = typeof window === 'undefined' ? FRAME : readFrame(text);
  return isNarrow() ? { ...f, side: false, right: false, bottom: false } : f;
};

function Provider({ children }: { children: ReactNode }) {
  const { g, views, walks } = useStudio();
  const ws = useWorkspace();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const here = pathname === '/';
  const parsed = useMemo(() => parseAddress(new URLSearchParams(params.toString())), [params]);
  /** On the screens of the changes the workspace stays where it was. */
  const stayed = useRef<Address>(START);
  if (here) stayed.current = parsed;
  const at = here ? parsed : stayed.current;
  const atRef = useRef(at);
  atRef.current = at;
  const change = useOpenChange(here ? at.change : null, at.level, at.full, g);

  // ---------- documents, as they were left ----------
  const doc = docOf(at);
  const left = useRef(new Map<string, Address>());
  const last = useRef<Partial<Record<Act, Address>>>({});
  if (doc) {
    left.current.set(isRoot(at) ? doc : at.path.at(-1)!, at);
    last.current[actOf(at)] = at;
  }

  // ---------- the way of seeing, as it was last chosen ----------
  const modes = useRef<Modes>({});
  /** A step of a filter is listed in the table; the way that was chosen is given back after it. */
  const borrowed = useRef<'asked' | 'shown' | null>(null);
  if (doc) {
    // Asked for, it takes a moment until the address has it.
    if (borrowed.current === 'asked' && at.lens === 'table') borrowed.current = 'shown';
    else if (borrowed.current === 'shown' && at.lens !== 'table') borrowed.current = null;
    if (!borrowed.current) modes.current[at.level] = { lens: at.lens, beside: at.beside };
  }

  const [frame, setFrameState] = useState<Frame>(firstFrame);
  const setFrame = useCallback<Ui['setFrame']>((change) => {
    setFrameState((f) => {
      const next = change(f);
      if (next !== f && !isNarrow()) {
        try {
          localStorage.setItem(KEPT, JSON.stringify(next));
        } catch {
          /* no storage: kept as long as the tab */
        }
      }
      return next;
    });
  }, []);

  const [popped, setPopped] = useState<{ anchor: Anchor; content: ReactNode; palette?: boolean; label?: string; n: number } | null>(null);
  const [fresh, setFreshId] = useState<string | null>(null);
  const [fixing, setFixing] = useState<string | null>(null);
  const [step, setStepAt] = useState<StepAt | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  /** Each is a new one, also right after another: what was typed there is not typed here. */
  const pops = useRef(0);

  const pop = useCallback<Ui['pop']>((anchor, content, opts) => {
    if (anchor) opener.current ??= document.activeElement as HTMLElement | null;
    else opener.current = null;
    setPopped(anchor ? { anchor, content, ...opts, n: ++pops.current } : null);
  }, []);
  const closePop = useCallback((refocus: boolean) => {
    if (refocus) opener.current?.focus?.();
    opener.current = null;
    setPopped(null);
  }, []);

  const go = useCallback<Ui['go']>(
    (to, how) => {
      const next = leadTo(atRef.current, to, how?.chosen ? null : modes.current);
      const href = hrefOf(next);
      if (!here) return router.push(href);
      if (href === hrefOf(atRef.current)) return;
      atRef.current = next;
      // The same page with another query: no request for it.
      window.history[how?.replace ? 'replaceState' : 'pushState'](null, '', href);
    },
    [here, router],
  );

  const show = useCallback<Ui['show']>(
    (to) => {
      const next = { ...START, ...to };
      const id = docOf(next);
      const was = left.current.get(id);
      const inside = isRoot(next) && !next.path.length && was ? { path: was.path } : {};
      go({ ...next, ...inside, lens: atRef.current.lens, beside: atRef.current.beside, on: to.on === undefined ? (was?.on ?? null) : to.on });
    },
    [go],
  );

  const open = useCallback<Ui['open']>(
    (id, how) => {
      if (!g) return;
      const now = atRef.current;
      const walk = now.level === 'content' && now.view ? walks[now.view] : null;
      // What is in the open document is chosen there, not taken out of it.
      const here = !now.change && now.level === 'content' && refOf(id).kind === 'entry';
      if (here && !how && (now.view ? walk?.entries.has(id) : !now.all && idsIn(g, now, null).includes(id))) return go({ on: id, ...(now.view ? { path: [] } : {}) });
      show(placeOf(g, id, how));
    },
    [g, go, show, walks],
  );
  const build = useCallback<Ui['build']>(
    (type) => {
      const now = atRef.current;
      const here = now.level === 'model' && !now.change && (!now.view || g?.mm.types[type]?.group === now.view);
      go({ ...(here ? {} : { ...START, level: 'model' as const }), lens: 'graph', beside: null, on: typeNode(type) }, { chosen: true });
    },
    [g, go],
  );
  const mark = useCallback<Ui['mark']>((id) => go({ on: id }, { replace: true }), [go]);
  const enter = useCallback<Ui['enter']>(
    (id, way) => {
      if (!g) return;
      if (way) return go({ path: way, on: id });
      if (atRef.current.change) {
        // It is only looked at: what differs in it is in the details.
        go({ on: id }, { replace: true });
        return setFrame((f) => fold(f, 'right', true));
      }
      const ref = refOf(id);
      if (ref.kind === 'type') return build(ref.name);
      if (ref.kind !== 'entry' || kidsOf(g, id).length) return open(id, { alone: true });
      go({ on: id }, { replace: true });
      setFrame((f) => fold(f, 'right', true));
      setFixing(NAME);
    },
    [g, go, open, build, setFrame],
  );

  const act = useCallback<Ui['act']>(
    (to) => {
      const now = atRef.current;
      setFrame((f) => {
        const same = f.side && f.act === to && (to === 'changes' || here);
        return same ? fold(f, 'side', false) : { ...f, side: true, act: to };
      });
      if (here && actOf(now) === to) return;
      if (to === 'changes') {
        // The one that was looked at last, while there is such a change; else the one being worked on.
        const was = last.current.changes;
        const { changes, currentChange, helper } = ws.latest();
        if (here && was?.change && helper && (was.change === currentChange || changes?.some((c) => c.name === was.change))) return go(was);
        if (here && currentChange && helper) go({ ...START, change: currentChange });
        return;
      }
      go(last.current[to] ?? (to === 'model' ? { ...START, level: 'model' } : to === 'views' ? { ...START, all: true } : (g ? homeOf(g) : START)));
    },
    [g, go, here, setFrame, ws],
  );

  // The list on the left is of the kind that is shown, however it was come to.
  // The changes stay open beside it once asked for there.
  const kind = doc && here ? actOf(at) : null;
  const arrived = useRef(true);
  useEffect(() => {
    const first = arrived.current;
    // So is a change that was the document: its list goes with it.
    arrived.current = kind === null || kind === 'changes';
    if (kind) setFrame((f) => (f.act === kind || (f.act === 'changes' && !first) ? f : { ...f, act: kind }));
    else if (!here) setFrame((f) => (f.act === 'changes' ? f : { ...f, act: 'changes' }));
  }, [kind, here, setFrame]);
  useEffect(() => {
    borrowed.current = null;
    setStepAt(null);
  }, [doc]);
  const setStep = useCallback<Ui['setStep']>(
    (to) => {
      setStepAt(to);
      const { lens, beside, level } = atRef.current;
      if (to && lens !== 'table' && lens !== 'gallery') {
        borrowed.current = 'asked';
        go({ lens: 'table', beside: beside === 'table' ? null : beside }, { replace: true });
      } else if (!to && borrowed.current && modes.current[level]) {
        borrowed.current = null;
        go(modes.current[level]!, { replace: true });
      }
    },
    [go],
  );

  // ---------- an address that names nothing, or no document yet ----------
  useEffect(() => {
    if (!g || !here) return;
    const put = (to: Address | Partial<Address>) => go({ ...START, ...to }, { replace: true });
    if (!doc) {
      const place = at.on && g.has(at.on) ? placeOf(g, at.on) : homeOf(g);
      const next = { ...START, ...place };
      return put({ ...next, lens: at.lens !== FIRST[at.level] ? at.lens : firstLens(g, next), beside: at.beside });
    }
    if (at.change) {
      // What was gone into may be left out when only what changed is drawn.
      if (change?.g && !at.path.every((id) => change.g!.has(id))) go({ path: [] }, { replace: true });
      return;
    }
    const lost = at.level === 'model' ? !!at.view && !typeGroups(g.mm).has(at.view) : at.view ? !views[at.view] : !at.all && !at.path.every((id) => g.has(id));
    if (!lost) return;
    // Something renamed has no file for a moment: what was shown stays that long.
    const t = setTimeout(() => {
      if (at.level === 'model') return put({ level: 'model', lens: at.lens });
      if (at.view) return put({ all: true });
      const there = at.path.findIndex((id) => !g.has(id));
      const path = at.path.slice(0, there);
      put(path.length ? { path, on: path.at(-1)!, lens: at.lens } : homeOf(g));
    }, 600);
    return () => clearTimeout(t);
  }, [g, here, doc, at, views, go, change]);


  // A change is opened where something changed: in its model, when nothing did in its content.
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (!at.change) asked.current = null;
    if (!at.change || !change?.c || asked.current === at.change) return;
    asked.current = at.change;
    if (at.level !== 'content' || at.on || at.path.length) return;
    const n = (level: 'content' | 'model') => SIGNS.reduce((sum, s) => sum + tally(change.c!, isOf(level))[s], 0);
    if (!n('content') && n('model')) go({ level: 'model' }, { replace: true });
  }, [at, change, go]);

  const chosen = useMemo(() => {
    if (at.change) {
      const { c } = change ?? {};
      if (!c) return null;
      if (at.on && (viewOf(at.on) ? c.signs.has(at.on) : c.g.has(at.on))) return at.on;
      return [...at.path].reverse().find((id) => c.g.has(id)) ?? null;
    }
    if (!g || !doc) return null;
    if (at.on && g.has(at.on)) return at.on;
    if (at.level === 'content' && at.view) return views[at.view] ? viewNode(at.view) : null;
    if (at.level === 'model' && at.view) return g.has(doc) ? doc : null;
    const own = [...at.path].reverse().find((id) => g.has(id));
    return own ?? null;
  }, [g, views, at, doc, change]);

  const setFresh = useCallback<Ui['setFresh']>(
    (id) => {
      setFreshId(id);
      // It is named in its details; a type on the graph.
      if (id && refOf(id).kind !== 'type') setFrame((f) => fold(f, 'right', true));
    },
    [setFrame],
  );

  const typesDir = ws.config?.typesDir;
  const fix = useCallback<Ui['fix']>(
    (f) => {
      const href = findingHref(f, typesDir);
      if (!href || !g) return;
      const to = parseAddress(new URLSearchParams(href.slice(2)));
      if (to.level === 'model') return to.on && g.has(to.on) ? build(to.on.slice(5)) : go({ ...START, ...to }, { chosen: true });
      const limits = f.relation && g.mm.relations[f.relation]?.condition;
      const section = f.view ? 'Filter' : limits ? 'Who sees it' : f.relation ? linksSection(f.relation) : f.field === 'body' ? 'Text' : 'Fields';
      setFrame((x) => ({ ...fold(x, 'right', true), section }));
      setFixing(f.field ?? null);
      if (to.on && g.has(to.on)) return show(placeOf(g, to.on));
      show({ ...to, on: null });
    },
    [g, build, go, setFrame, show, typesDir],
  );

  const findings = useMemo(() => {
    const out = new Map<string, Finding[]>();
    // They are about what is checked out, not about another change.
    if (change && !change.current) return out;
    for (const f of ws.findings ?? []) {
      const key = f.entry ?? (typesDir && f.file?.startsWith(`${typesDir}/`) ? `type:${f.file.slice(typesDir.length + 1).replace(/\.json$/, '')}` : f.view ? viewNode(f.view) : null);
      if (key) out.set(key, [...(out.get(key) ?? []), f]);
    }
    return out;
  }, [ws.findings, typesDir, change]);

  // ---------- keys ----------
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey || document.querySelector('dialog[open]')) return;
      const part = ({ b: 'side', i: 'right', j: 'bottom' } as Record<string, Part>)[e.key.toLowerCase()];
      if (part) {
        e.preventDefault();
        setFrame((f) => fold(f, part));
      } else if (e.key === '\\' && here) {
        e.preventDefault();
        go({ beside: atRef.current.beside ? null : atRef.current.lens === 'nest' ? 'graph' : 'nest' });
      }
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [go, here, setFrame]);

  // ---------- closing what floats ----------
  useEffect(() => {
    if (!popped) return;
    const down = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.pop, .pal, dialog, .snack')) closePop(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
      e.preventDefault();
      closePop(true);
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', key);
    };
  }, [popped, closePop]);

  const value = useMemo<Ui>(
    () => ({ at, go, show, open, mark, build, enter, change, chosen, frame, setFrame, act, fix, fixing, setFixing, pop, fresh, setFresh, step, setStep, findings }),
    [at, go, show, open, mark, build, enter, change, chosen, frame, setFrame, act, fix, fixing, pop, fresh, setFresh, step, setStep, findings],
  );

  return (
    <UiContext.Provider value={value}>
      {children}
      {popped?.palette && (
        <>
          <div className="veil" />
          <div key={popped.n} className="pal" role="dialog" aria-label={popped.label}>
            {popped.content}
          </div>
        </>
      )}
      {popped && !popped.palette && (
        <Pop key={popped.n} anchor={popped.anchor} label={popped.label}>
          {popped.content}
        </Pop>
      )}
    </UiContext.Provider>
  );
}

/** A box beside what opened it, inside the window, above it when there is more room. */
function Pop({ anchor, children, label }: { anchor: Anchor; children: ReactNode; label?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const place = () => {
      const [w, h] = [el.offsetWidth, el.offsetHeight];
      if (anchor.right !== undefined) {
        const right = anchor.right + 12;
        const left = anchor.left - w - 12;
        el.style.left = `${right + w < innerWidth - 10 ? right : left > 10 ? left : Math.max(10, innerWidth - w - 10)}px`;
        el.style.top = `${Math.max(10, Math.min(innerHeight - h - 10, anchor.top))}px`;
        return;
      }
      const under = anchor.bottom + 6;
      const over = anchor.top - h - 6;
      el.style.left = `${Math.max(10, Math.min(innerWidth - w - 10, anchor.left))}px`;
      el.style.top = `${under + h < innerHeight - 10 ? under : over > 10 ? over : Math.max(10, innerHeight - h - 10)}px`;
    };
    place();
    const seen = new ResizeObserver(place);
    seen.observe(el);
    return () => seen.disconnect();
  }, [anchor]);
  return (
    <div ref={ref} className="pop" role="dialog" aria-label={label}>
      {children}
    </div>
  );
}
