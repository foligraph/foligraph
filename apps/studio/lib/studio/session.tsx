'use client';
/**
 * Editing in the Studio: every edit is written to the working copy at once
 * and can be undone; edits made within a few seconds of each other are one
 * commit that names them. The first edit of the published version asks for a
 * name, starts a change under it, and is then made there.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { linksOf, type Links, type Metamodel, type MigrationProposal, type ViewDefinition, type ViewWalk } from '@foligraph/core';
import { MigrationDialog, type Choice } from '@/components/studio/MigrationDialog';
import { NameChangeDialog } from '@/components/studio/NameChangeDialog';
import { errorText } from '../helper';
import { useNotices } from '../notices';
import { useWorkspace } from '../workspace';
import { newErrors, writeModel, type Draft } from './edits';
import { StudioGraph } from './graph';
import { cleanMetamodel } from './model';
import { Recorder, restore, type Files } from './record';
import { walkOf } from './views';

/** Edits this close together are committed as one. */
const COMMIT_AFTER = 4000;
const LOG_MAX = 300;

export type SaveState = 'saved' | 'writing' | 'waiting' | 'committing' | 'failed';

interface Done {
  message: string;
  before: Files;
  after: Files;
}

export interface StudioSession {
  g: StudioGraph | null;
  links: Links | null;
  views: Record<string, ViewDefinition>;
  /** What each view comes to, by its name. */
  walks: Record<string, ViewWalk>;
  /** Writes an edit; false: it was not made (no change was started, or it failed). */
  edit: (message: string, run: (d: Draft) => Promise<void>) => Promise<boolean>;
  /** An edit of the metamodel; asks about the entries that no longer match it. */
  editModel: (message: string, change: (mm: Metamodel) => Metamodel) => Promise<boolean>;
  undo: () => Promise<void>;
  canUndo: boolean;
  /** What was edited on this change, in words, oldest first. */
  log: string[];
  state: SaveState;
  /** Commits what is waiting now. */
  settle: () => Promise<void>;
}

export const StudioContext = createContext<StudioSession | null>(null);

export function useStudio(): StudioSession {
  const s = useContext(StudioContext);
  if (!s) throw new Error('useStudio outside StudioProvider');
  return s;
}
/** A graph is there once the content is read. */
export function useGraph(): StudioGraph {
  const { g } = useStudio();
  if (!g) throw new Error('The content is not read yet');
  return g;
}

/** Lets the workspace's other screens wait for the edits before they switch branches. */
export const settling: { current: () => Promise<void> } = { current: () => Promise.resolve() };

const logKey = (root: string, change: string) => `foligraph-studio-log:${root}:${change}`;

export function StudioProvider({ children }: { children: ReactNode }) {
  const ws = useWorkspace();
  const { fail } = useNotices();
  const wsRef = useRef(ws);
  wsRef.current = ws;
  const graph = ws.repo?.graph;
  const mm = ws.repo?.metamodel;
  const g = useMemo(() => (graph && mm ? new StudioGraph(graph, mm) : null), [graph, mm]);
  const links = useMemo(() => (g ? linksOf(g.delivered, g.mm) : null), [g]);
  const views = ws.repo?.views ?? ws.views;
  const walks = useMemo(() => {
    const out: Record<string, ViewWalk> = {};
    if (g && links) for (const v of Object.values(views)) out[v.name] = walkOf(v, g, links);
    return out;
  }, [g, links, views]);

  const [state, setState] = useState<SaveState>('saved');
  const [toast, setToast] = useState<{ text: string; undo: boolean; n: number } | null>(null);
  const [history, setHistory] = useState<Done[]>([]);
  const done = useRef<Done[]>([]);
  const [log, setLog] = useState<string[]>([]);
  const [asking, setAsking] = useState<{ message: string; answer: (ok: boolean) => void } | null>(null);
  const [migrating, setMigrating] = useState<{ proposals: MigrationProposal[]; after: Metamodel; answer: (c: Choice[] | null) => void } | null>(null);

  // ---------- the list of edits, kept with the change ----------
  const change = ws.currentChange;
  const root = ws.session?.root;
  const logAt = change && root ? logKey(root, change) : null;
  useEffect(() => {
    done.current = [];
    setHistory([]);
    let kept: string[] = [];
    try {
      kept = logAt ? ((JSON.parse(localStorage.getItem(logAt) ?? '[]') as string[]) ?? []) : [];
    } catch {
      /* a list that cannot be read starts again */
    }
    setLog(kept);
  }, [logAt]);
  const writeLog = useCallback((next: (l: string[]) => string[]) => {
    setLog((l) => {
      const out = next(l).slice(-LOG_MAX);
      const { currentChange, session } = wsRef.current.latest();
      try {
        if (currentChange && session) localStorage.setItem(logKey(session.root, currentChange), JSON.stringify(out));
      } catch {
        /* no storage: the list lives as long as the tab */
      }
      return out;
    });
  }, []);

  const say = useCallback((text: string, undo: boolean) => setToast((t) => ({ text, undo, n: (t?.n ?? 0) + 1 })), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.undo ? 6000 : 3000);
    return () => clearTimeout(t);
  }, [toast]);

  // ---------- commits ----------
  const waiting = useRef<{ files: Set<string>; messages: string[] }>({ files: new Set(), messages: [] });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const committing = useRef<Promise<void>>(Promise.resolve());

  const commitNow = useCallback((): Promise<void> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    committing.current = committing.current.then(async () => {
      const { files, messages } = waiting.current;
      if (!files.size) return;
      waiting.current = { files: new Set(), messages: [] };
      const w = wsRef.current;
      if (!w.latest().helper) return setState('saved');
      setState('committing');
      try {
        const list = messages.length ? messages : ['Undo the last edits'];
        const subject = list.length === 1 ? list[0]! : `${list[0]!} and ${list.length - 1} more edit${list.length === 2 ? '' : 's'}`;
        await w.commit(list.length === 1 ? subject : `${subject}\n\n${list.map((m) => `- ${m}`).join('\n')}`, [...files]);
        if (!waiting.current.files.size) setState('saved');
      } catch (e) {
        // They stay in the working copy, and go with the next commit.
        for (const f of files) waiting.current.files.add(f);
        waiting.current.messages.unshift(...messages);
        setState('failed');
        fail(e, 'The edits are in your working copy, but were not committed');
      }
    });
    return committing.current;
  }, [fail]);

  const later = useCallback(
    (files: Iterable<string>, message: string | null, undone = false) => {
      for (const f of files) waiting.current.files.add(f);
      if (message) {
        const i = undone ? waiting.current.messages.lastIndexOf(message) : -1;
        if (i >= 0) waiting.current.messages.splice(i, 1);
        else waiting.current.messages.push(undone ? `Undo: ${message}` : message);
      }
      setState(wsRef.current.latest().helper ? 'waiting' : 'saved');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void commitNow(), COMMIT_AFTER);
    },
    [commitNow],
  );

  // ---------- edits, one after another ----------
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const inTurn = useCallback(<T,>(run: () => Promise<T>): Promise<T> => {
    const p = queue.current.then(run, run);
    queue.current = p.catch(() => undefined);
    return p;
  }, []);

  const settle = useCallback(async () => {
    await queue.current;
    await commitNow();
  }, [commitNow]);
  useEffect(() => {
    settling.current = settle;
    return () => {
      settling.current = () => Promise.resolve();
    };
  }, [settle]);
  const pathname = usePathname();
  useEffect(() => {
    if (pathname !== '/') void settle();
  }, [pathname, settle]);
  useEffect(() => {
    const hide = () => document.visibilityState === 'hidden' && void commitNow();
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, [commitNow]);

  /** On the published version: asks for a change to edit on. */
  const writable = useCallback(async (message: string): Promise<boolean> => {
    if (wsRef.current.latest().canEdit) return true;
    return new Promise<boolean>((answer) => setAsking({ message, answer }));
  }, []);

  const make = useCallback(
    (message: string, run: (d: Draft) => Promise<void>): Promise<boolean> =>
      inTurn(async () => {
        if (!(await writable(message))) return false;
        const w = wsRef.current;
        const { fs, config, repo } = w.latest();
        if (!fs || !config || !repo) return false;
        setState('writing');
        const recorder = new Recorder(fs);
        const draft: Draft = { fs: recorder, config, g: new StudioGraph(repo.graph, repo.metamodel), views: repo.views };
        try {
          await run(draft);
          const after = await recorder.after();
          if (!after.size) {
            setState((s) => (s === 'writing' ? (waiting.current.files.size ? 'waiting' : 'saved') : s));
            return true;
          }
          await w.refreshRepo();
          const one = { message, before: recorder.before, after };
          done.current = [...done.current.slice(-99), one];
          setHistory(done.current);
          writeLog((l) => [...l, message]);
          later(after.keys(), message);
          say(message, true);
          return true;
        } catch (e) {
          // Half an edit is none: put back what was already written.
          await restore(fs, recorder.before, [config.contentDir, config.typesDir, config.viewsDir]).catch(() => undefined);
          await w.refreshRepo();
          setState(waiting.current.files.size ? 'waiting' : 'saved');
          fail(e, `Not done: ${message}`);
          return false;
        }
      }),
    [fail, inTurn, later, say, writable, writeLog],
  );

  const editModel = useCallback(
    async (message: string, change: (mm: Metamodel) => Metamodel): Promise<boolean> => {
      const { core, repo, config } = wsRef.current.latest();
      if (!core || !repo || !config) return false;
      const before = cleanMetamodel(repo.metamodel);
      const after = cleanMetamodel(change(repo.metamodel));
      const errors = newErrors(config, before, after);
      if (errors.length) {
        fail(new Error(errors[0]!.message), 'The model does not allow this');
        return false;
      }
      const proposals = core.proposeMigrations(before, after, repo.graph);
      let choices: Choice[] = [];
      if (proposals.length) {
        const answer = await new Promise<Choice[] | null>((resolve) => setMigrating({ proposals, after, answer: resolve }));
        setMigrating(null);
        if (!answer) return false;
        choices = answer;
      }
      const migrations = choices.flatMap((c, i) => ('op' in c ? [{ op: c.op, affected: proposals[i]!.affected }] : []));
      return make(message, (d) => writeModel(d, change(d.g.mm), migrations));
    },
    [fail, make],
  );

  const undo = useCallback(
    () =>
      inTurn(async () => {
        const last = done.current.at(-1);
        const w = wsRef.current;
        const { fs, config } = w.latest();
        if (!last || !fs || !config) return;
        try {
          for (const [p, text] of last.after) if ((await fs.reread(p)) !== text) throw new Error(`${p} was changed by someone else since.`);
          setState('writing');
          await restore(fs, last.before, [config.contentDir, config.typesDir, config.viewsDir]);
          done.current = done.current.slice(0, -1);
          setHistory(done.current);
          await w.refreshRepo();
          writeLog((l) => {
            const i = l.lastIndexOf(last.message);
            return i < 0 ? l : [...l.slice(0, i), ...l.slice(i + 1)];
          });
          later(last.after.keys(), last.message, true);
          say(`Undone: ${last.message}`, false);
        } catch (e) {
          done.current = done.current.slice(0, -1);
          setHistory(done.current);
          const { text } = errorText(e);
          fail(new Error(text), `Could not undo "${last.message}"`);
        }
      }),
    [fail, inTurn, later, say, writeLog],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.key.toLowerCase() !== 'z') return;
      const t = e.target as HTMLElement;
      if (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || !done.current.length) return;
      e.preventDefault();
      void undo();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [undo]);

  const value = useMemo<StudioSession>(
    () => ({ g, links, views, walks, edit: make, editModel, undo, canUndo: history.length > 0, log, state, settle }),
    [g, links, views, walks, make, editModel, undo, history, log, state, settle],
  );

  return (
    <StudioContext.Provider value={value}>
      {children}
      <div className="snack-slot" role="status" aria-live="polite">
        {toast && (
          <div className="snack" key={toast.n}>
            <span>{toast.text}</span>
            {toast.undo && history.length > 0 && (
              <button type="button" onClick={() => void undo()}>
                Undo
              </button>
            )}
          </div>
        )}
      </div>
      <NameChangeDialog
        edit={asking?.message ?? null}
        onAnswer={(ok) => {
          asking?.answer(ok);
          setAsking(null);
        }}
      />
      <MigrationDialog proposals={migrating?.proposals ?? null} after={migrating?.after ?? { types: {}, relations: {} }} onApply={(c) => migrating?.answer(c)} onClose={() => migrating?.answer(null)} />
    </StudioContext.Provider>
  );
}
