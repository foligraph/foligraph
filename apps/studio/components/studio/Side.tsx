'use client';
/**
 * The list of the place chosen at the left edge: the content as a tree from
 * the sites down, and the rest of it kind by kind under the groups of the
 * model; the views; the types by their groups; what differs in a change, the edits of the one at hand and the
 * other changes.
 */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { OpenChange } from '@/lib/studio/change';
import { isOf, SIGNS } from '@/lib/studio/compare';
import { fold } from '@/lib/studio/frame';
import { groupNode, refOf, typeNode, type StudioGraph } from '@/lib/studio/graph';
import { chainOf, docOf, EVERYTHING, kidsOf, listedIn, roots, TYPES, viewNode, viewOf } from '@/lib/studio/place';
import { useStudio } from '@/lib/studio/session';
import { viewTitle } from '@/lib/studio/views';
import { useNotices } from '@/lib/notices';
import { useCurrentChange, useWorkspace } from '@/lib/workspace';
import { changeTitle, IconButton } from '../Frame';
import { StartChangeDialog } from '../StartChangeDialog';
import { useActions } from './actions';
import { Sign, Tile } from './Glyph';
import { Mark, signLabel } from './Marks';
import { anchorOf, isNarrow, useUi } from './Ui';

/** A list longer than this is cut, and read on at a click. */
const SHOWN = 200;

export function Side() {
  const { frame } = useUi();
  const { g } = useStudio();
  // What is unfolded stays so while another list is shown.
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const tree = { open, setOpen };
  const name = { content: 'Content', views: 'Views', model: 'Model', changes: 'Changes' }[frame.act];
  return (
    <aside className="side" aria-label={name}>
      {frame.act === 'changes' ? <Changes /> : !g ? <Waiting name={name} /> : frame.act === 'content' ? <Content {...tree} /> : frame.act === 'views' ? <Views /> : <Model {...tree} />}
    </aside>
  );
}

const Head = ({ children, name }: { children?: ReactNode; name: string }) => (
  <div className="ph">
    <h2>{name}</h2>
    <span className="sp" />
    {children}
  </div>
);

const Waiting = ({ name }: { name: string }) => (
  <>
    <Head name={name} />
    <div className="scroll" aria-busy="true">
      {Array.from({ length: 9 }, (_, i) => (
        <span key={i} className="sk" style={{ width: `${88 - ((i * 37) % 40)}%` }} />
      ))}
    </div>
  </>
);

/**
 * A section that folds; in a tree (`item`), the button that folds it is the tree item its rows are in (a tree holds
 * tree items only), named "Section <name>" so that it is not taken for an entry of the same name.
 */
function Section({ name, n, folded = false, item = false, children }: { name: string; n?: number; folded?: boolean; item?: boolean; children: ReactNode }) {
  const [shut, setShut] = useState(folded);
  return (
    <>
      <div className="sec" role="presentation">
        <button type="button" aria-expanded={!shut} onClick={() => setShut(!shut)} {...(item ? { role: 'treeitem', 'aria-level': 1, 'aria-label': `Section ${name}` } : {})}>
          <Sign name="chev" />
          {name}
          {n !== undefined && <small>{n}</small>}
        </button>
      </div>
      {!shut && children}
    </>
  );
}

// ---------- trees ----------

interface Open {
  open: ReadonlySet<string>;
  setOpen: (change: (o: ReadonlySet<string>) => ReadonlySet<string>) => void;
}
interface TreeNode {
  id: string;
  key: string;
  depth: number;
  kids: boolean;
  nth: number;
  among: number;
  /** In place of a node: how many more there are. */
  more?: { of: string; left: number };
}

/** The rows of a tree as far as it is unfolded; a node may be in it more than once, but never in itself. */
function treeRows(g: StudioGraph, ids: string[], open: ReadonlySet<string>, shown: Record<string, number>, depth = 0, before = ''): TreeNode[] {
  const up = before.split('>');
  const all = ids.filter((id) => !up.includes(id));
  const cut = all.slice(0, shown[before] ?? SHOWN);
  const rows = cut.flatMap((id, i) => {
    const key = before + id;
    const kids = listedIn(g, id).filter((k) => k !== id && !up.includes(k));
    const row: TreeNode = { id, key, depth, kids: kids.length > 0, nth: i + 1, among: all.length };
    return [row, ...(kids.length && open.has(key) ? treeRows(g, kids, open, shown, depth + 1, `${key}>`) : [])];
  });
  if (cut.length < all.length) rows.push({ id: '', key: `${before}+`, depth, kids: false, nth: cut.length + 1, among: all.length, more: { of: before, left: all.length - cut.length } });
  return rows;
}

function Tree({ label, groups, open, setOpen, onPick }: Open & { label: string; groups: { key: string; label: string | null; ids: string[] }[]; onPick: (n: TreeNode) => void }) {
  const { g } = useStudio();
  const ui = useUi();
  const { chosen } = ui;
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<Record<string, number>>({});
  const [focus, setFocus] = useState<string | null>(null);

  // What is chosen anywhere is shown here: the way to it is unfolded.
  useEffect(() => {
    if (!g || !chosen) return;
    const rows = [...(box.current?.querySelectorAll<HTMLElement>('.row[data-id]') ?? [])];
    if (rows.some((r) => r.dataset.id === chosen)) return;
    const chain = chainOf(g, chosen);
    setOpen((o) => {
      const next = new Set(o);
      for (let i = 1; i < chain.length; i++) next.add(chain.slice(0, i).join('>'));
      return next.size === o.size ? o : next;
    });
  }, [g, chosen, setOpen]);
  useEffect(() => {
    box.current?.querySelector('.row.on')?.scrollIntoView({ block: 'nearest' });
  }, [chosen, open]);

  const toggle = useCallback((key: string, to?: boolean) => setOpen((o) => {
    const next = new Set(o);
    if (to ?? !o.has(key)) next.add(key);
    else next.delete(key);
    return next;
  }), [setOpen]);

  const lists = useMemo(() => groups.map((x) => ({ ...x, rows: g ? treeRows(g, x.ids, open, shown) : [] })), [g, groups, open, shown]);
  const rows = lists.flatMap((x) => x.rows);
  const tab = rows.some((r) => r.key === focus) ? focus : (rows.find((r) => r.id === chosen)?.key ?? rows[0]?.key);

  const onKey = (e: KeyboardEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.row[data-key]');
    const n = el && rows.find((r) => r.key === el.dataset.key);
    if (!n || e.metaKey || e.ctrlKey || e.altKey) return;
    const all = [...box.current!.querySelectorAll<HTMLElement>('.row[data-key]')];
    const i = all.indexOf(el);
    const isOpen = open.has(n.key);
    const run = ({
      ArrowDown: () => all[i + 1]?.focus(),
      ArrowUp: () => all[i - 1]?.focus(),
      Home: () => all[0]?.focus(),
      End: () => all.at(-1)?.focus(),
      ArrowRight: () => n.kids && (isOpen ? all[i + 1]?.focus() : toggle(n.key, true)),
      ArrowLeft: () => (n.kids && isOpen ? toggle(n.key, false) : box.current!.querySelector<HTMLElement>(`[data-key="${CSS.escape(n.key.split('>').slice(0, -1).join('>'))}"]`)?.focus()),
    } as Record<string, () => void>)[e.key];
    if (!run) return;
    e.preventDefault();
    run();
  };

  const pick = (n: TreeNode) => {
    if (n.more) return setShown((s) => ({ ...s, [n.more!.of]: (s[n.more!.of] ?? SHOWN) + SHOWN }));
    // Chosen again, it folds or unfolds; else what it holds is shown with it.
    if (n.kids) toggle(n.key, chosen === n.id ? undefined : true);
    onPick(n);
  };

  return (
    <div role="tree" aria-label={label} ref={box} onKeyDown={onKey}>
      {lists.map((x) => {
        const body = x.rows.map((n) => <Row key={n.key} n={n} open={open.has(n.key)} on={!!chosen && chosen === n.id} tab={n.key === tab} bad={!!ui.findings.get(n.id)?.some((f) => f.severity === 'error')} onFocus={setFocus} onPick={pick} onFold={toggle} inSection={x.label !== null} />);
        return x.label === null ? (
          <div key={x.key} className="loose" role="presentation">
            {body}
          </div>
        ) : (
          <Section key={x.key} name={x.label} item>
            {body}
          </Section>
        );
      })}
    </div>
  );
}

const Row = memo(
  function Row({ n, open, on, tab, bad, onFocus, onPick, onFold, inSection = false }: { n: TreeNode; open: boolean; on: boolean; tab: boolean; bad: boolean; onFocus: (key: string) => void; onPick: (n: TreeNode) => void; onFold: (key: string) => void; inSection?: boolean }) {
    const { g } = useStudio();
    const entry = !n.more && refOf(n.id).kind === 'entry';
    const look = n.more ? null : g!.look(n.id);
    const limits = entry ? g!.conditions(n.id) : [];
    const places = entry ? g!.wholes(n.id).length : 0;
    /** Held only because the base of its owner holds it; where from is said at the first of them, not at what is in it. */
    const echo = entry && g!.echo(n.id);
    const owner = echo ? n.id.slice(0, n.id.lastIndexOf('/')) : '';
    const from = echo && !g!.echo(owner) ? g!.cameFrom(owner, null, n.id) : null;
    return (
      <button
        type="button"
        role="treeitem"
        className={`row${on ? ' on' : ''}${n.more ? ' rest' : ''}${echo ? ' took' : ''}`}
        data-id={n.id}
        data-key={n.key}
        aria-level={n.depth + (inSection ? 2 : 1)}
        aria-posinset={n.nth}
        aria-setsize={n.among}
        aria-expanded={n.kids ? open : undefined}
        aria-selected={on}
        tabIndex={tab ? 0 : -1}
        style={{ paddingLeft: 8 + n.depth * 14 }}
        title={look ? [look.name, look.sub, ...limits.map((c) => c.text), places > 1 ? `A part of ${places}` : ''].filter(Boolean).join('\n') : undefined}
        onFocus={() => onFocus(n.key)}
        onClick={(e) => ((e.target as Element).closest('[data-fold]') ? onFold(n.key) : onPick(n))}
      >
        {Array.from({ length: n.depth }, (_, i) => (
          <span key={i} className="guide" style={{ left: 15 + i * 14 }} />
        ))}
        <span className="no" data-fold={n.kids || undefined}>
          {n.kids && <Sign name="chev" />}
        </span>
        {look ? (
          <>
            <Tile look={look} />
            <span className="tx">{look.name}</span>
            {bad && <small className="dot" role="img" aria-label="Has an error" />}
            {limits.length > 0 && (
              <small>
                <Sign name="eye" label="Not everyone sees it" />
              </small>
            )}
            {entry && g!.entry(n.id)!.abstract && !g!.prototype(n.id) && <small>prototype</small>}
            {from && <small>from {g!.name(from)}</small>}
            {places > 1 && <small>×{places}</small>}
            {look.count !== undefined && <small>{refOf(n.id).kind === 'library' ? listedIn(g!, n.id).length : look.count}</small>}
          </>
        ) : (
          <span className="tx">Show {Math.min(SHOWN, n.more!.left)} more of {n.among}</span>
        )}
      </button>
    );
  },
  (a, b) => a.n.key === b.n.key && a.n.kids === b.n.kids && a.n.nth === b.n.nth && a.n.among === b.n.among && a.n.more?.left === b.n.more?.left && a.open === b.open && a.on === b.on && a.tab === b.tab && a.bad === b.bad && a.onPick === b.onPick,
);

function Content(tree: Open) {
  const g = useStudio().g!;
  const ui = useUi();
  const groups = useMemo(() => roots(g), [g]);
  return (
    <>
      <Head name="Content">
        <IconButton name="fold" label="Fold all" onClick={() => tree.setOpen(() => new Set())} />
      </Head>
      <div className="scroll">
        <Tree label="Content" groups={groups} {...tree} onPick={(n) => ui.open(n.id, { chain: n.key.split('>') })} />
        {!g.all().length && <p className="pad note">There is no content yet. New entry, above the middle, makes the first one.</p>}
      </div>
    </>
  );
}

function Model(tree: Open) {
  const g = useStudio().g!;
  const ui = useUi();
  const groups = useMemo(() => {
    const named = g.groupNames().map(groupNode).filter((id) => kidsOf(g, id).length);
    const loose = g.types().filter((t) => !g.mm.types[t]!.group).map(typeNode);
    return [{ key: 'types', label: null, ids: [...named, ...loose] }];
  }, [g]);
  const all = ui.at.level === 'model' && docOf(ui.at) === TYPES && !ui.at.on;
  return (
    <>
      <Head name="Model">
        <IconButton name="fold" label="Fold all" onClick={() => tree.setOpen(() => new Set())} />
      </Head>
      <div className="scroll">
        <button type="button" className={`row${all ? ' on' : ''}`} aria-current={all || undefined} onClick={() => ui.show({ level: 'model', on: null })}>
          <span className="no" />
          <Tile look={{ hue: 214, glyph: null, letters: '', picture: null }} sign="model" />
          <span className="tx">All types</span>
          <small>{g.types().length}</small>
        </button>
        <Tree label="Model" groups={groups} {...tree} onPick={(n) => ui.open(n.id)} />
      </div>
    </>
  );
}

function Views() {
  const { g, views, walks } = useStudio();
  const ui = useUi();
  const act = useActions();
  const doc = docOf(ui.at);
  const line = (id: string, name: string, n: number, run: () => void) => (
    <button key={id} type="button" className={`row vw${doc === id ? ' on' : ''}`} aria-current={doc === id || undefined} onClick={run}>
      <Tile look={{ hue: 214, glyph: null, letters: '', picture: null }} sign={id === EVERYTHING ? 'map' : 'views'} />
      <span className="tx">{name}</span>
      {ui.findings.get(id)?.some((f) => f.severity === 'error') && <small className="dot" role="img" aria-label="Has an error" />}
      <small>{n}</small>
    </button>
  );
  const list = Object.values(views).map((v) => ({ v, name: viewTitle(v) })).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <Head name="Views" />
      <nav className="scroll" aria-label="Views">
        {line(EVERYTHING, 'Everything', g!.all().length, () => ui.show({ all: true }))}
        {list.map(({ v, name }) => line(viewNode(v.name), name, walks[v.name]?.entries.size ?? 0, () => ui.show({ view: v.name, on: null })))}
        <button type="button" className="row vw lk" onClick={(e) => act.newView(anchorOf(e.currentTarget))}>
          <Sign name="plus" />
          <span className="tx">New view</span>
        </button>
      </nav>
    </>
  );
}

// ---------- changes ----------

const STATE = { draft: 'Draft', 'in-review': 'In review', closed: 'Closed', merged: 'Published' } as const;

function Changes() {
  const ws = useWorkspace();
  const router = useRouter();
  const pathname = usePathname();
  const ui = useUi();
  const [start, setStart] = useState(false);
  const { change: open, setFrame } = ui;
  const current = useCurrentChange();
  const studio = useStudio();
  const others = (ws.changes ?? []).filter((c) => c.name !== open?.name);
  const away = () => isNarrow() && setFrame((f) => ({ ...f, side: false }));
  return (
    <>
      <Head name="Changes">{ws.helper && <IconButton name="plus" label="Start a change" onClick={() => setStart(true)} />}</Head>
      <div className="scroll">
        {open ? (
          <Differing open={open} state={ws.changes?.find((c) => c.name === open.name)?.state} />
        ) : (
          !ws.currentChange && (
            <Section name={ws.helper ? 'Published version' : ws.name}>
              <p className="pad note">{ws.helper ? 'This is what is published. Your first edit asks for a name and starts a change.' : 'A folder edited directly, without git.'}</p>
            </Section>
          )
        )}
        {(open ? open.current : ws.currentChange || !ws.helper) && <Edits ahead={!!current?.ahead} />}
        {ws.helper && (
          <Section name={open ? 'Other changes' : 'All changes'}>
            {others.slice(0, 30).map((c) => (
              <button key={c.name} type="button" className="row" title={`${changeTitle(c.name)}: see what differs in it`} onClick={() => (ui.show({ change: c.name }), away())}>
                <Sign name="changes" />
                <span className="tx">{changeTitle(c.name)}</span>
                <small>{c.name === ws.currentChange ? 'Yours now' : STATE[c.state]}</small>
              </button>
            ))}
            {!others.length && <p className="pad note">{ws.changes ? 'There are none.' : 'Reading them…'}</p>}
            <Link href="/changes/" className={`row lk${pathname === '/changes/' || pathname === '/changes' ? ' on' : ''}`} onClick={away}>
              <Sign name="table" />
              <span className="tx">Switch to one, or discard it</span>
            </Link>
          </Section>
        )}
      </div>
      <div className="foot">
        <button type="button" className="chip" onClick={() => void studio.settle().then(() => (ws.close(), router.push('/')))}>
          <Sign name="folder" />
          Open another repository
        </button>
      </div>
      <StartChangeDialog open={start} onClose={() => setStart(false)} />
    </>
  );
}

/** What differs in the change that is open: each one is shown in the drawing, and in the details what was and what is. */
function Differing({ open, state }: { open: OpenChange; state: keyof typeof STATE | undefined }) {
  const ui = useUi();
  const { c } = open;
  const groups = useMemo(() => {
    if (!c) return [];
    const of = (key: string, name: string, kind: (id: string) => boolean) => {
      const all = [...c.signs].filter(([id]) => kind(id)).map(([id, sign]) => {
        const view = viewOf(id);
        const look = view === null ? c.g.look(id) : { ...VIEW, name: viewTitle((c.views.is[view] ?? c.views.was[view])!), sub: '' };
        return { id, sign, look };
      });
      return { key, name, all: all.sort((a, b) => SIGNS.indexOf(a.sign) - SIGNS.indexOf(b.sign) || a.look.name.localeCompare(b.look.name)) };
    };
    return [of('content', 'Content', isOf('content')), of('model', 'Model', isOf('model')), of('views', 'Views', (id) => viewOf(id) !== null)].filter((x) => x.all.length);
  }, [c]);
  const rest = c ? [...open.other, ...c.quiet] : [];
  const pick = (id: string) => {
    const level = c && viewOf(id) === null && isOf('model')(id) ? ('model' as const) : viewOf(id) === null ? ('content' as const) : ui.at.level;
    ui.go({ level, on: id, ...(level === ui.at.level ? {} : { path: [] }) }, { replace: true });
    ui.setFrame((f) => (isNarrow() ? { ...f, side: false } : fold(f, 'right', true)));
  };
  return (
    <>
      <p className="pad note">
        {open.current
          ? state === 'merged'
            ? 'This change is published. Start another one to go on.'
            : state === 'in-review'
              ? 'In review. What you edit now is added to it.'
              : 'Only you see this change until it is sent for review.'
          : `${state ? `${STATE[state]}. ` : ''}You only look at this change: what you work on stays as it is.`}
      </p>
      {groups.map((x) => (
        <Section key={x.key} name={x.name} n={x.all.length}>
          <Cut all={x.all} at={x.all.findIndex((y) => y.id === ui.chosen)}>
            {({ id, sign, look }) => (
              <button key={id} type="button" className={`row is-${sign}${ui.chosen === id ? ' on' : ''}`} aria-current={ui.chosen === id || undefined} title={[look.name, look.sub, signLabel(sign)].filter(Boolean).join('\n')} onClick={() => pick(id)}>
                <Mark sign={sign} />
                {viewOf(id) === null ? <Tile look={look} /> : <Tile look={look} sign="views" />}
                <span className="tx">{look.name}</span>
                <small>{look.sub}</small>
              </button>
            )}
          </Cut>
        </Section>
      ))}
      {c && !c.signs.size && <p className="pad note">{open.current ? 'Nothing is changed yet.' : 'Nothing differs in it.'}</p>}
      {!c && !open.error && Array.from({ length: 5 }, (_, i) => <span key={i} className="sk" style={{ width: `${88 - ((i * 37) % 40)}%` }} />)}
      {rest.length > 0 && (
        <Section name="Other files" n={rest.length} folded>
          <ul className="edits">
            {rest.slice(0, SHOWN).map((f) => (
              <li key={f}>
                <span className="mono" title={f}>
                  {f}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
const VIEW = { hue: 214, glyph: null, letters: '', picture: null };

/** As many of a list as can be read, and the rest at a click; the one `at` is always among them. */
function Cut<T>({ all, at, children }: { all: T[]; at: number; children: (x: T) => ReactNode }) {
  const [n, setN] = useState(SHOWN);
  const shown = Math.max(n, at + 1);
  return (
    <>
      {all.slice(0, shown).map(children)}
      {shown < all.length && (
        <button type="button" className="row lk" onClick={() => setN(shown + SHOWN)}>
          <span className="tx">
            Show {Math.min(SHOWN, all.length - shown)} more of {all.length}
          </span>
        </button>
      )}
    </>
  );
}

/** The edits of the change at hand in the order they were made, and the way back. */
function Edits({ ahead }: { ahead: boolean }) {
  const ws = useWorkspace();
  const studio = useStudio();
  const { fail, notify } = useNotices();
  const { log } = studio;
  return (
    <Section name="Your edits" n={log.length || undefined}>
      <ul className="edits">
        {[...log].reverse().map((text, i) => (
          <li key={log.length - i}>
            <span title={text}>{text}</span>
            {i === 0 && studio.canUndo && <IconButton name="undo" label={`Undo: ${text} (⌘Z)`} onClick={() => void studio.undo()} />}
          </li>
        ))}
        {!log.length && <li className="note">{ahead ? 'None in this browser yet.' : 'No edits yet.'}</li>}
      </ul>
      {studio.state === 'failed' && (
        <button type="button" className="row lk" onClick={() => void studio.settle()}>
          <Sign name="undo" />
          <span className="tx">Try to commit again</span>
        </button>
      )}
      {ws.currentChange && studio.state === 'saved' && ws.session?.dirty && (
        <button type="button" className="row lk" onClick={() => ws.commit('Edits made outside of the Studio').then((t) => notify('success', t), (e) => fail(e))}>
          <Sign name="ok" />
          <span className="tx">Commit what else is in the folder</span>
        </button>
      )}
    </Section>
  );
}
