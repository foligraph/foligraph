'use client';
/**
 * The one document in the middle: where it is and what it is called, the way
 * it is seen, and a second way beside it when asked for. The lenses only
 * show, choose and lead on; editing is in the details. A change is such a
 * document too: both of its versions as one graph, what differs marked.
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ViewDefinition, ViewWalk } from '@foligraph/core';
import { LENSES, type Lens } from '@/lib/studio/address';
import type { OpenChange } from '@/lib/studio/change';
import { isOf, SIGNS, tally } from '@/lib/studio/compare';
import { refOf, type StudioGraph } from '@/lib/studio/graph';
import { Nesting } from '@/lib/studio/nest';
import { actOf, addsTo, docOf, EVERYTHING, onModelGraph, idsIn, isRoot, kidsOf, levelOf, TYPES, viewOf } from '@/lib/studio/place';
import { StudioContext, useGraph, useStudio } from '@/lib/studio/session';
import { asSteps, viewTitle } from '@/lib/studio/views';
import { count, human } from '@/lib/studio/words';
import { changeTitle, IconButton } from '../Frame';
import { Sign, type SignName } from './Glyph';
import { GalleryLens, TableLens, type ListState } from './Lists';
import { Mark, MarksContext, marksOf } from './Marks';
import { ModelLens } from './ModelLens';
import { NestLens } from './NestLens';
import { useActions } from './actions';
import { useWhere } from './Based';
import { anchorOf, useUi } from './Ui';

/** With the library that lays it out: loaded when a graph is first seen. */
const GraphLens = lazy(() => import('./GraphLens'));

const LOOKS: Record<Lens, { label: string; sign: SignName }> = {
  nest: { label: 'Nested', sign: 'nest' },
  graph: { label: 'Graph', sign: 'graph' },
  gallery: { label: 'Gallery', sign: 'grid' },
  table: { label: 'Table', sign: 'table' },
};

export interface LensProps {
  /** The document, as one id. */
  doc: string;
  /** Everything in it. */
  ids: string[];
  view: ViewDefinition | null;
  walk: ViewWalk | null;
}

export function StudioSkeleton() {
  return (
    <main id="main" className="panes" aria-busy="true">
      <section className="grpe on">
        <div className="bar">
          <div className="where">
            <span className="sk" style={{ width: 220, height: 28 }} />
          </div>
        </div>
        <div className="body">
          <div className="gal">
            {Array.from({ length: 8 }, (_, i) => (
              <span key={i} className="sk" style={{ height: 150 }} />
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}

/** In short what it is, beside its name. */
function factsOf(g: StudioGraph, id: string, walk: ViewWalk | null): string {
  if (viewOf(id)) return count(walk?.entries.size ?? 0, 'entry');
  if (id === EVERYTHING) return count(g.all().length, 'entry');
  if (id === TYPES) return count(g.types().length, 'type');
  const ref = refOf(id);
  if (ref.kind === 'group') return count(kidsOf(g, id).length, 'type');
  if (ref.kind === 'library' || ref.kind === 'type') return count(g.of(ref.name).length, 'entry');
  const parts = kidsOf(g, id).length;
  const places = g.wholes(id).length;
  return [g.look(id).sub, parts > 0 && count(parts, 'part'), places > 1 && `shared by ${places}`].filter(Boolean).join(', ');
}

export function Studio() {
  const { change } = useUi();
  return change ? <Changed change={change} /> : <Document />;
}

// ---------- a change ----------

/** Everything the lenses draw is read from the graph of both versions, with a sign for what differs. */
function Changed({ change }: { change: OpenChange }) {
  const studio = useStudio();
  const { at } = useUi();
  const { c, g, error } = change;
  const both = useMemo(() => g && { ...studio, g, views: {}, walks: {}, links: null }, [studio, g]);
  const marks = useMemo(() => (c ? marksOf(c) : null), [c]);
  if (c && both && marks) {
    const n = SIGNS.reduce((sum, s) => sum + tally(c, isOf(at.level))[s], 0);
    const none = n || at.full ? null : c.signs.size ? (
      <p>
        {at.level === 'model' ? 'The model is as it was.' : 'The content is as it was.'}
        <br />
        What changed is in the list on the left.
      </p>
    ) : (
      <p>
        Nothing differs from the published version{change.current ? ' yet' : ''}.
        {change.current && (
          <>
            <br />
            Edit anything, and it is shown here.
          </>
        )}
      </p>
    );
    return (
      <StudioContext.Provider value={both}>
        <MarksContext.Provider value={marks}>
          <Document instead={none} />
        </MarksContext.Provider>
      </StudioContext.Provider>
    );
  }
  if (!error) return <StudioSkeleton />;
  return (
    <main id="main" className="panes">
      <section className="grpe" aria-label={changeTitle(change.name)}>
        <div className="bar">
          <div className="where">
            <nav className="crumbs" aria-label="Where you are">
              <span>Changes</span>
            </nav>
            <div className="head">
              <h1>{changeTitle(change.name)}</h1>
            </div>
          </div>
        </div>
        <div className="body">
          <div className="empty" role="alert">
            <p>{error.text}</p>
            {!error.gone && (
              <button type="button" className="chip" onClick={change.again}>
                Try again
              </button>
            )}
          </div>
        </div>
      </section>
    </main>
  );
}

/** What of the change is drawn, and what its signs mean, each with how many there are. */
function ChangeBar({ change }: { change: OpenChange }) {
  const { at, go } = useUi();
  const c = change.c!;
  const of = { content: tally(c, isOf('content')), model: tally(c, isOf('model')) };
  const n = (level: 'content' | 'model') => SIGNS.reduce((sum, s) => sum + of[level][s], 0);
  return (
    <div className="chg">
      {((n('content') > 0 && n('model') > 0) || !n(at.level)) && c.signs.size > 0 && (
        <div className="lens" role="group" aria-label="What is shown of it">
          {(['content', 'model'] as const).map((level) => (
            <button key={level} type="button" aria-pressed={at.level === level} onClick={() => go({ level, path: [], on: null })}>
              {level === 'model' ? 'Model' : 'Content'} <small>{n(level)}</small>
            </button>
          ))}
        </div>
      )}
      <div className="lens" role="group" aria-label="How much is shown">
        <button type="button" aria-pressed={!at.full} title="What changed, and what it is tied to" onClick={() => go({ full: false }, { replace: true })}>
          Only changes
        </button>
        <button type="button" aria-pressed={at.full} title="Also what is as it was" onClick={() => go({ full: true }, { replace: true })}>
          Everything
        </button>
      </div>
      <span className="tally">
        {SIGNS.filter((s) => of[at.level][s]).map((s) => (
          <span key={s}>
            <Mark sign={s} /> {of[at.level][s]} {s}
          </span>
        ))}
      </span>
    </div>
  );
}

// ---------- the document ----------

/** `instead`: what is said in place of the drawing, when there is nothing to draw. */
function Document({ instead }: { instead?: ReactNode }) {
  const g = useGraph();
  const ui = useUi();
  const { at, go, change } = ui;
  const act = useActions();
  const { whereThen } = useWhere();
  const { views, walks, links } = useStudio();
  const doc = docOf(at);
  const found = at.level === 'content' && at.view ? (views[at.view] ?? null) : null;
  // A view being renamed has no file for a moment: what was shown stays.
  const last = useRef<{ view: ViewDefinition; walk: ViewWalk } | null>(null);
  if (found && walks[found.name]) last.current = { view: found, walk: walks[found.name]! };
  const kept = at.level === 'content' && at.view && last.current?.view.name === at.view ? last.current : null;
  const view = found ?? kept?.view ?? null;
  const walk = kept?.walk ?? null;
  const shelf = at.level === 'content' && refOf(doc).kind === 'library';

  const nested = at.lens === 'nest' || at.beside === 'nest';
  const group = at.level === 'model' ? at.view : null;
  const nesting = useMemo(
    () => (nested ? new Nesting(g, { level: at.level, group, ids: shelf ? g.of(doc.slice(4)) : null, view: view && walk && links ? { view: asSteps(view, g), walk, links } : null }) : null),
    [nested, g, at.level, group, shelf, shelf ? doc : '', view, walk, links], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const way = useMemo(() => (nesting && !shelf ? nesting.way(at.path) : []), [nesting, shelf, at.path]);
  const differ = change?.c?.signs;
  const ids = useMemo(() => {
    const all = idsIn(g, at, walk);
    // Side by side, what differs stands first.
    return differ ? [...all.filter((id) => differ.has(id)), ...all.filter((id) => !differ.has(id))] : all;
  }, [g, walk, differ, at.level, at.view, at.all, at.change, at.path]); // eslint-disable-line react-hooks/exhaustive-deps

  const [kind, setKind] = useState<{ doc: string; type: string | null }>({ doc, type: null });
  const list: ListState = { kind: kind.doc === doc ? kind.type : null, setKind: (type) => setKind({ doc, type }) };

  // ---------- where it is ----------
  const inside = at.lens === 'nest' && way.length ? way.map((n) => n.id) : at.path;
  const root = isRoot(at);
  const crumbs = root ? [doc, ...(at.lens === 'nest' ? way.map((n) => n.id) : [])] : inside.filter((id) => g.has(id));
  const nameOf = (id: string) => (change && id === doc ? changeTitle(change.name) : id === EVERYTHING ? 'Everything' : id === TYPES ? 'All types' : viewOf(id) ? (view ? viewTitle(view) : human(viewOf(id)!)) : g.look(id).name);
  const toCrumb = (i: number) => {
    if (root) return go({ path: crumbs.slice(1, i + 1), on: i ? crumbs[i]! : null });
    go({ path: crumbs.slice(0, i + 1), on: crumbs[i]! });
  };
  const here = crumbs.at(-1) ?? doc;
  /** What is new goes to what is chosen: said before it is clicked. */
  const adds = addsTo(g, at);

  // Back to what it is in, from anywhere on the sheet, or when nothing has the focus.
  const up = useRef<() => void>(() => undefined);
  up.current = () => crumbs.length > 1 && toCrumb(crumbs.length - 2);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const on = e.target as HTMLElement;
      if (e.key !== 'Backspace' || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      if (on !== document.body && (!on.closest('#main') || on.closest('input, textarea, select, [contenteditable]'))) return;
      e.preventDefault();
      up.current();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);

  if (!doc) return <StudioSkeleton />;

  const props: LensProps = { doc, ids, view, walk };
  const pane = (lens: Lens, beside: boolean) => {
    const other = beside ? at.lens : at.beside;
    const set = (l: Lens) => {
      if (l === lens) return;
      // Chosen for both sides, they change places.
      const spare = l === other ? lens : other;
      go(beside ? { beside: l, lens: spare! } : { lens: l, beside: spare });
    };
    return (
      <section key={beside ? 'beside' : 'main'} className="grpe" aria-label={`${nameOf(here)}, ${LOOKS[lens].label}`}>
        <div className="bar">
          {beside ? (
            <span className="sp" />
          ) : (
            <div className="where">
              <nav className="crumbs" aria-label="Where you are">
                {crumbs.length < 2 && <span>{!root && g.prototype(here) ? 'Prototypes' : { model: 'Model', views: 'Views', content: 'Content', changes: 'Changes' }[actOf(at)]}</span>}
                {crumbs.slice(0, -1).map((id, i, all) => {
                  if (all.length > 4 && i > 0 && i < all.length - 2) return i === 1 ? <span key="…"><Sign name="chev" />…</span> : null;
                  return (
                    <span key={`${i}:${id}`}>
                      {i > 0 && <Sign name="chev" />}
                      <button type="button" onClick={() => toCrumb(i)}>
                        {nameOf(id)}
                      </button>
                    </span>
                  );
                })}
              </nav>
              <div className="head">
                <h1 title={nameOf(here)}>{nameOf(here)}</h1>
                <span>{change && here === doc ? (change.current ? 'compared with the published version' : 'compared with the version it began from') : factsOf(g, here, walk)}</span>
              </div>
            </div>
          )}
          {!beside && !change && (
            <button type="button" className="chip adds" title={adds} onClick={(e) => {
              const at = anchorOf(e.currentTarget);
              // What is added to a part the page has from its base is asked about first.
              const owner = ui.at.level === 'content' ? levelOf(g, ui.at).owner : null;
              if (!owner) return act.create(at);
              void whereThen(owner, (_, fresh) => fresh.create(at), at);
            }}>
              <Sign name="plus" />
              <span>{adds}</span>
            </button>
          )}
          <div className="lens" role="group" aria-label="How you see it">
            {LENSES[at.level].map((l) => (
              <button key={l} type="button" aria-pressed={lens === l} title={LOOKS[l].label} onClick={() => set(l)}>
                <Sign name={LOOKS[l].sign} />
                <span>{LOOKS[l].label}</span>
              </button>
            ))}
          </div>
          {at.beside ? (
            <IconButton name="x" label="Close this side" onClick={() => go(beside ? { beside: null } : { lens: at.beside!, beside: null })} />
          ) : (
            <IconButton name="split" label="See it in two ways, side by side (⌘\)" onClick={() => go({ beside: lens === 'nest' ? 'graph' : 'nest' })} />
          )}
        </div>
        {change && !beside && <ChangeBar change={change} />}
        {instead ? (
          <div className="body">
            <div className="empty">{instead}</div>
          </div>
        ) : (
          lensOf(lens)
        )}
      </section>
    );
  };
  const lensOf = (lens: Lens) => (
      <>
        {lens === 'nest' && nesting && <NestLens {...props} nesting={nesting} way={way} before={shelf ? at.path : []} />}
        {lens === 'graph' && onModelGraph(at) && <ModelLens key={doc} {...props} />}
        {lens === 'graph' && !onModelGraph(at) && (
          <Suspense fallback={<div className="body" aria-busy="true" />}>
            <GraphLens key={doc} {...props} />
          </Suspense>
        )}
        {lens === 'gallery' && <GalleryLens key={doc} {...props} state={list} />}
        {lens === 'table' && <TableLens key={doc} {...props} state={list} />}
      </>
  );
  return (
    <main id="main" className="panes">
      {pane(at.lens, false)}
      {at.beside && at.beside !== at.lens && pane(at.beside, true)}
    </main>
  );
}
