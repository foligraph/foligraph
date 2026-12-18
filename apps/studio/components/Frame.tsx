'use client';
/**
 * The frame every screen stands in: the title bar with the one search, the
 * places at the left edge and the list of the chosen one, the document in
 * the middle, its details, problems and data below, and a status line. What
 * is around the document folds away and is resized by its edge.
 */
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { dragged, EDGES, fold, foldsAt, showTab, within, type Part } from '@/lib/studio/frame';
import { onModelGraph, type Act } from '@/lib/studio/place';
import { useStudio } from '@/lib/studio/session';
import { count } from '@/lib/studio/words';
import { useCurrentChange, useWorkspace } from '@/lib/workspace';
import { StartChangeDialog } from './StartChangeDialog';
import { useActions } from './studio/actions';
import { Bottom } from './studio/Bottom';
import { Details } from './studio/Details';
import { Sign, type SignName } from './studio/Glyph';
import { Side } from './studio/Side';
import { anchorOf, isNarrow, useUi } from './studio/Ui';

export const reviewHref = (name: string) => `/changes/review/?name=${encodeURIComponent(name)}`;
/** "spring-lobby" as "Spring lobby". */
export const changeTitle = (name: string) => name.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());

/**
 * The leaf of Foligraph (brand/foligraph-leaf.svg): a page whose veins are a tree of entries.
 * The veins are cut out of it, so the ground shows through them; it is drawn in the colour of the text around it.
 */
export function Leaf({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="6 8 50 50" className={className} aria-hidden="true">
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
        <rect width="64" height="64" fill="#fff" />
        <path d="M14 50L40 24M23 41V29M30 34H43" stroke="#000" strokeWidth="3.2" strokeLinecap="round" fill="none" />
        <circle cx="40.5" cy="23.5" r="4" />
        <circle cx="23" cy="28.5" r="4" />
        <circle cx="43.5" cy="34" r="4" />
      </mask>
      <g mask={`url(#${id})`} fill="currentColor">
        <path d="M10 54C10 30 24 10 54 10C54 40 34 54 10 54Z" />
        <path d="M8.5 55.5L14 50" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      </g>
    </svg>
  );
}

const Logo = () => (
  <Link href="/" className="logo" aria-label="Foligraph Studio: home">
    <Leaf />
  </Link>
);

/** A button that is only a picture. */
export function IconButton({ name, label, onClick, pressed, className }: { name: SignName; label: string; onClick: (e: React.MouseEvent<HTMLButtonElement>) => void; pressed?: boolean; className?: string }) {
  return (
    <button type="button" className={`ib${className ? ` ${className}` : ''}`} aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}>
      <Sign name={name} />
    </button>
  );
}

/** While the address is not read yet, and while nothing is open: the frame without its parts. */
export function BareFrame({ children, says }: { children?: ReactNode; says?: string }) {
  return (
    <div className="bench bare">
      <header className="title">
        <Logo />
        <div className="grow">
          <b className="word">foligraph</b>
          <span className="by">Studio</span>
        </div>
        {says && (
          <span className="says-bar" role="status">
            {says}
          </span>
        )}
      </header>
      <div className="mid">{children}</div>
    </div>
  );
}

export function Frame({ children }: { children: ReactNode }) {
  const ws = useWorkspace();
  const ui = useUi();
  const here = usePathname() === '/';
  const bench = useRef<HTMLDivElement>(null);
  if (ws.status !== 'loading' && ws.status !== 'ready') {
    return <BareFrame says={ws.status === 'starting' || ws.status === 'connecting' ? 'Connecting…' : ws.status === 'error' ? 'Could not open the working copy' : 'No working copy is open'}>{children}</BareFrame>;
  }
  const { frame, setFrame } = ui;
  // The details are of the document: on the screens of the changes there is none, and a type is edited on its graph.
  const right = frame.right && here && !onModelGraph(ui.at);
  const size = (part: Part) => `${frame.size[part]}px`;
  return (
    <div
      ref={bench}
      className={`bench${frame.side ? '' : ' no-side'}${right ? '' : ' no-right'}${frame.bottom ? '' : ' no-bottom'}`}
      style={{ '--sw': size('side'), '--rw': size('right'), '--bh': size('bottom') } as CSSProperties}
    >
      <Title />
      <Acts />
      <Side />
      <Sash part="side" label="Width of the list" bench={bench} />
      <div
        className="mid"
        onPointerDownCapture={() => {
          // Over the document, what lay on it is put away.
          if (isNarrow() && (frame.side || frame.right)) setFrame((f) => ({ ...f, side: false, right: false }));
        }}
      >
        {children}
      </div>
      <Sash part="bottom" label="Height of the bottom panel" bench={bench} />
      <Bottom />
      <Sash part="right" label="Width of the details" bench={bench} />
      <Details open={right} />
      <Status />
    </div>
  );
}

const VAR: Record<Part, string> = { side: '--sw', right: '--rw', bottom: '--bh' };

/** An edge between two parts: dragged, moved by arrow keys, put back by a double click; dragged far in, its part folds away. */
function Sash({ part, label, bench }: { part: Part; label: string; bench: React.RefObject<HTMLDivElement | null> }) {
  const { frame, setFrame } = useUi();
  const [on, setOn] = useState(false);
  const { usual, min, max } = EDGES[part];
  const sizeAt = (e: { clientX: number; clientY: number }) => {
    const r = bench.current!.getBoundingClientRect();
    return part === 'side' ? e.clientX - r.left - 72 : part === 'right' ? r.right - 12 - e.clientX : r.bottom - 34 - e.clientY;
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    el.setPointerCapture(e.pointerId);
    setOn(true);
    let size = frame.size[part];
    const move = (m: globalThis.PointerEvent) => {
      size = sizeAt(m);
      // Kept when it is let go: until then only the grid follows the pointer.
      bench.current!.classList.toggle(`no-${part}`, foldsAt(part, size));
      bench.current!.style.setProperty(VAR[part], `${within(part, size)}px`);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      setOn(false);
      // Folded away, it comes back as wide as it was.
      if (foldsAt(part, size)) bench.current?.style.setProperty(VAR[part], `${frame.size[part]}px`);
      setFrame((f) => dragged(f, part, size));
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  };
  const key = (e: KeyboardEvent) => {
    const step = ({ ArrowLeft: -1, ArrowRight: 1, ArrowUp: 1, ArrowDown: -1 } as Record<string, number>)[e.key];
    if (!step) return;
    e.preventDefault();
    setFrame((f) => dragged(f, part, within(part, f.size[part] + 16 * step * (part === 'right' ? -1 : 1))));
  };
  return (
    <div
      className={`sash ${part === 'bottom' ? 'h' : 'v'} sash-${part}${on ? ' on' : ''}`}
      role="separator"
      tabIndex={0}
      aria-orientation={part === 'bottom' ? 'horizontal' : 'vertical'}
      aria-label={label}
      aria-valuenow={frame.size[part]}
      aria-valuemin={min}
      aria-valuemax={max}
      onPointerDown={down}
      onDoubleClick={() => setFrame((f) => dragged(f, part, usual))}
      onKeyDown={key}
    />
  );
}

// ---------- the title bar ----------

function Title() {
  const ws = useWorkspace();
  const { g } = useStudio();
  const { at, frame, setFrame } = useUi();
  const here = usePathname() === '/';
  return (
    <header className="title">
      <Logo />
      <div className="grow">
        <b title={ws.session?.root}>{ws.name}</b>
        <Doing />
      </div>
      {g ? <Find /> : <span className="cmd" />}
      <div className="grow end">
        <IconButton className="f-side" name="left" label="List (⌘B)" pressed={frame.side} onClick={() => setFrame((f) => fold(f, 'side'))} />
        <IconButton className="f-bottom" name="low" label="Problems and data (⌘J)" pressed={frame.bottom} onClick={() => setFrame((f) => fold(f, 'bottom'))} />
        {here && !onModelGraph(at) && <IconButton name="right" label="Details (⌘I)" pressed={frame.right} onClick={() => setFrame((f) => fold(f, 'right'))} />}
        <NextStep />
      </div>
    </header>
  );
}

/** What is being worked on, and whether it is kept. */
function Doing() {
  const ws = useWorkspace();
  const studio = useStudio();
  const { setFrame, show } = useUi();
  const change = useCurrentChange();
  const n = studio.log.length;
  const said = !ws.helper
    ? 'saved in the folder'
    : !ws.currentChange
      ? 'edit anything to start a change'
      : { writing: 'saving…', waiting: 'saved', committing: 'saved', failed: 'saved, not committed', saved: n ? `${count(n, 'edit')}, saved` : change?.ahead ? 'saved' : 'no edits yet' }[studio.state];
  if (!ws.helper) return <span className="now">{said}</span>;
  return (
    <button type="button" className={`now${studio.state === 'failed' ? ' bad' : ''}`} title="What you are changing" onClick={() => (setFrame((f) => ({ ...f, side: true, act: 'changes' })), ws.currentChange && show({ change: ws.currentChange }))}>
      <Sign name="changes" />
      <strong>{ws.currentChange ? changeTitle(ws.currentChange) : 'Published version'}</strong>
      <span>{said}</span>
    </button>
  );
}

function Find() {
  const act = useActions();
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k') return;
      e.preventDefault();
      if (ref.current && !document.querySelector('dialog[open]')) act.find(anchorOf(ref.current));
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [act]);
  return (
    <button ref={ref} type="button" className="cmd" onClick={(e) => act.find(anchorOf(e.currentTarget))} aria-keyshortcuts="Meta+K Control+K" aria-haspopup="dialog">
      <Sign name="find" />
      <span>Find or do anything</span>
      <kbd>⌘K</kbd>
    </button>
  );
}

/** What is sent, in plain words, before it is. */
function Sending({ name }: { name: string }) {
  const studio = useStudio();
  const ui = useUi();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const earlier = (useCurrentChange()?.ahead ?? 0) > 0;
  const { log } = studio;
  return (
    <>
      <h4>{log.length ? 'What will be reviewed' : earlier ? 'Edits made earlier will be reviewed' : 'Nothing edited yet'}</h4>
      {log.length ? (
        <ul className="log">
          {[...log].reverse().map((m, i) => (
            <li key={i}>{m}</li>
          ))}
        </ul>
      ) : (
        <p>{earlier ? 'They were made in another browser, or outside of the Studio. The review lists them.' : 'Edit something first: there is nothing to review.'}</p>
      )}
      <div className="pop-foot">
        <button
          type="button"
          className="btn primary"
          disabled={busy || (!log.length && !earlier)}
          onClick={async () => {
            setBusy(true);
            await studio.settle();
            ui.pop(null);
            router.push(reviewHref(name));
          }}
        >
          {busy ? 'Saving…' : 'Go on'}
        </button>
      </div>
    </>
  );
}

/** The one button: what comes next. */
function NextStep() {
  const ws = useWorkspace();
  const ui = useUi();
  const pathname = usePathname();
  const change = useCurrentChange();
  const [start, setStart] = useState(false);
  let next = null;
  if (ws.currentChange && change?.state !== 'merged') {
    const name = ws.currentChange;
    next = pathname.startsWith('/changes/review') ? null : change?.reviewRequest ? (
      <Link className="go" href={reviewHref(name)}>
        See the review
      </Link>
    ) : (
      <button type="button" className="go" onClick={(e) => ui.pop(anchorOf(e.currentTarget), <Sending name={name} />, { label: 'Send for review' })}>
        Send for review
      </button>
    );
  } else if (ws.helper && ws.session) {
    next = (
      <button type="button" className="go" onClick={() => setStart(true)}>
        Start a change
      </button>
    );
  }
  return (
    <>
      {next}
      <StartChangeDialog open={start} onClose={() => setStart(false)} />
    </>
  );
}

// ---------- the left edge, and the bottom one ----------

const ACTS: { act: Act; label: string; sign: SignName }[] = [
  { act: 'content', label: 'Content', sign: 'content' },
  { act: 'views', label: 'Views', sign: 'views' },
  { act: 'model', label: 'Model', sign: 'model' },
  { act: 'changes', label: 'Changes', sign: 'changes' },
];

function Acts() {
  const { frame, act } = useUi();
  const { log } = useStudio();
  return (
    <nav className="acts" aria-label="Places">
      {ACTS.map((a) => (
        <button key={a.act} type="button" aria-pressed={frame.side && frame.act === a.act} className={frame.act === a.act ? 'at' : undefined} onClick={() => act(a.act)}>
          <Sign name={a.sign} />
          <span>{a.label}</span>
          {a.act === 'changes' && log.length > 0 && (
            <span className="badge" aria-label={count(log.length, 'edit')}>
              {log.length}
            </span>
          )}
        </button>
      ))}
      <span className="sp" />
      <Theme />
    </nav>
  );
}

export const THEME = 'foligraph-studio-theme';
/** Light or dark: as the computer has it, until it is chosen here. */
function Theme() {
  const turn = () => {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    try {
      localStorage.setItem(THEME, root.dataset.theme);
    } catch {
      /* no storage: until the tab is closed */
    }
  };
  return (
    <button type="button" aria-label="Light or dark" title="Light or dark" onClick={turn}>
      <Sign name="theme" />
    </button>
  );
}

function Status() {
  const ws = useWorkspace();
  const { g } = useStudio();
  const { setFrame, chosen, frame } = useUi();
  const here = usePathname() === '/';
  const errors = ws.findings?.filter((f) => f.severity === 'error').length ?? 0;
  const warnings = (ws.findings?.length ?? 0) - errors;
  const hosting = ws.session?.hosting;
  const says = ws.findings === null ? 'Checking…' : errors ? count(errors, 'problem') : warnings ? count(warnings, 'warning') : 'No problems';
  return (
    <footer className="status">
      <button type="button" className={errors ? 'bad' : undefined} aria-expanded={frame.bottom && frame.tab === 'problems'} onClick={() => setFrame((f) => showTab(f, 'problems'))}>
        <Sign name={errors || warnings ? 'alert' : 'ok'} />
        {says}
      </button>
      <span className="sp" />
      {here && chosen && <span className="opt mono">{chosen}</span>}
      {g && <span className="opt">{count(g.all().length, 'entry')}</span>}
      {hosting && (
        <span className="opt">
          {hosting.owner}/{hosting.repo} on {hosting.kind === 'github' ? 'GitHub' : 'GitLab'}
        </span>
      )}
    </footer>
  );
}
