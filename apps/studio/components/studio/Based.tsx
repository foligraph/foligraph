'use client';
/**
 * An entry based on another, in the details: where each thing comes from,
 * the way back to that of its base, what the base locks, and the part that
 * says what it is based on and what is based on it.
 */
import { useEffect, useMemo, type ReactNode } from 'react';
import { alwaysOwn, ownerOf, type ContentEntry, type FieldValue } from '@foligraph/core';
import { backTo, bases, differing, locks, onlyHere, replaceWith, setBase, setLock, unlink, type Thing } from '@/lib/studio/edits';
import type { NodeGroup, StudioGraph } from '@/lib/studio/graph';
import { attachable, docOf, fromBase, inTheBase, wayTo, type FromBase } from '@/lib/studio/place';
import { useGraph, useStudio } from '@/lib/studio/session';
import { count, lower } from '@/lib/studio/words';
import { IconButton } from '../Frame';
import type { Part } from './Accordion';
import { knowing, useActions } from './actions';
import { Sign, Tile } from './Glyph';
import { matches, Picker, type Choice } from './Picker';
import { anchorOf, besideOf, pickedWay, useUi, type Anchor } from './Ui';

/** What can be done about what comes from a base. */
export function useBased() {
  const g = useGraph();
  const ui = useUi();
  const { edit } = useStudio();
  return useMemo(() => {
    const choice = (p: string, run: () => void): Choice => ({ key: p, label: g.name(p), sub: g.look(p).sub, look: g.look(p), run });
    /** A new entry in the place of a part, for this one alone; it is chosen, to be changed. */
    const here = (owner: string, relation: string, part: string) => {
      let made = '';
      void edit(`${g.name(owner)} has its own ${g.name(part)}`, async (d) => void (made = await onlyHere(d, owner, relation, part))).then((ok) => ok && made && ui.mark(made));
    };
    const back = (path: string, what: Thing, label: string) => void edit(`${g.name(path)}: ${label} as in ${g.name(g.base(path)!)}`, (d) => backTo(d, path, what));
    const instead = (anchor: Anchor, owner: string, group: NodeGroup, part: string) => {
      const others = attachable(g, owner, group).filter((x) => x.how === 'link');
      ui.pop(
        anchor,
        <Picker
          title={`Instead of ${g.name(part)}, in ${g.name(owner)}`}
          placeholder="Find what is there"
          items={(q) => others.filter((x) => matches(q, g.name(x.path), g.look(x.path).sub)).map(({ path }) => choice(path, () => void edit(`${g.name(owner)}: ${g.name(path)} instead of ${g.name(part)}`, (d) => replaceWith(d, owner, group.relation!, part, path))))}
        />,
      );
    };
    /** What may be done here with a part that comes from the base. */
    const more = (anchor: Anchor, owner: string, group: NodeGroup, part: string) => {
      const name = g.name(part);
      const items: Choice[] = [
        { key: 'here', label: 'Change it only here', sign: 'write', run: () => here(owner, group.relation!, part) },
        { key: 'instead', label: 'Put another in its place…', sign: 'again', run: () => instead(anchor, owner, group, part) },
        { key: 'hide', label: 'Hide it here', sub: `it stays in ${g.name(g.base(owner)!)}`, sign: 'x', run: () => void edit(`Hid ${name} in ${g.name(owner)}`, (d) => unlink(d, owner, group.relation!, part)) },
      ];
      ui.pop(anchor, <Picker title={`${name} in ${g.name(owner)}`} placeholder="What to do" items={(q) => items.filter((c) => matches(q, c.label))} note={`Changed only here, it is one of its own, based on ${name}: it still gets what you do not change.`} />);
    };
    /** Locks or unlocks; where some have their own already, the person decides first. */
    const lock = (anchor: Anchor, path: string, what: Thing, label: string) => {
      const on = !locks(g, path, what);
      const run = (back: boolean) => void edit(`${on ? 'Locked' : 'Unlocked'} ${label} of ${g.name(path)}`, (d) => setLock(d, path, what, on, back));
      const others = on ? differing(g, path, what) : [];
      if (!others.length) return run(false);
      const names = others.map((p) => g.name(p));
      ui.pop(
        anchor,
        <Picker
          title={others.length === 1 ? `${names[0]} has its own ${label}` : `${others.length} have their own ${label}`}
          placeholder="What to do"
          items={(q) =>
            [
              { key: 'back', label: 'Bring back the shared one, and lock', sign: 'lock' as const, run: () => run(true) },
              { key: 'no', label: 'Do not lock it', sign: 'x' as const, run: () => undefined },
            ].filter((c) => matches(q, c.label))
          }
          note={`Own now: ${names.join(', ')}. ${others.length === 1 ? 'It' : 'Each'} would show that of ${g.name(path)} again.`}
        />,
      );
    };
    const baseOn = (anchor: Anchor, path: string) => {
      const may = bases(g, path);
      // Those that are there to be a base come first.
      may.sort((a, b) => Number(!!g.entry(b)!.abstract) - Number(!!g.entry(a)!.abstract));
      ui.pop(
        anchor,
        <Picker
          title={`${g.name(path)} is based on…`}
          placeholder="Find an entry"
          items={(q) => may.filter((p) => matches(q, g.name(p), g.look(p).sub)).map((p) => choice(p, () => void edit(`${g.name(path)} is based on ${g.name(p)}`, (d) => setBase(d, path, p))))}
          note={may.length ? 'It gets all that it does not say itself. What it has stays its own.' : `There is no other ${lower(g.look(path).sub)} that it could be based on.`}
        />,
      );
    };
    const alone = (path: string) => void edit(`${g.name(path)} is no longer based on ${g.name(g.base(path)!)}`, (d) => setBase(d, path, null));
    return { here, back, instead, more, lock, baseOn, alone };
  }, [g, ui, edit]);
}

const filled = (v: FieldValue | undefined) => v !== undefined && v !== null && v !== '';

/** Whether others are, or are meant to be, based on an entry: then it can lock things. */
/** Where the person said a change is made in the base: the document and the entry, while the Studio is open. */
const inBase = new Set<string>();
/** Says while it is open that it is; told when it goes. */
function Asking({ gone, children }: { gone: () => void; children: ReactNode }) {
  useEffect(() => gone, []); // eslint-disable-line react-hooks/exhaustive-deps
  return children;
}

/**
 * A change of what the open document has from its base: an entry it shares
 * with the base, or one it holds because the base does, or what is in such
 * an entry. Asked first whether it is changed in the base, and so everywhere,
 * or only in the document; neither, and nothing is changed.
 */
export function useWhere() {
  const g = useGraph();
  const ui = useUi();
  const { edit } = useStudio();
  return useMemo(() => {
    /** Makes each step on the way an entry of the document's own, an edit each; gives the last one, or null. */
    const ownWay = async (from: FromBase, steps = from.steps): Promise<string | null> => {
      let at = from.owner;
      for (const s of steps) {
        if (s.relation === null) {
          // What an entry of its own holds because its base does is its own already, by the same name.
          at = at === s.owner ? s.part : `${at}/${s.part.slice(s.part.lastIndexOf('/') + 1)}`;
          continue;
        }
        let made = '';
        const [owner, relation] = [at, s.relation];
        const ok = await edit(`${g.name(from.owner)} has its own ${g.name(s.part)}`, async (d) => void (made = await onlyHere(d, owner, relation, s.part)));
        if (!ok || !made) return null;
        at = made;
      }
      return at;
    };
    /** Beside the details, where a change is typed. */
    const beside = (): Anchor => besideOf(document.querySelector('.right')?.getBoundingClientRect() ?? { left: innerWidth / 2, right: innerWidth / 2, top: 120, bottom: 160 });
    const ask = (id: string, from: FromBase, anchor: Anchor | undefined, here: { label: string; sub: string; run: () => unknown }, there: { label: string; run: () => unknown }): Promise<boolean> =>
      new Promise((done) => {
        let said = false;
        const answer = (run: () => unknown) => {
          said = true;
          void Promise.resolve(run()).then((ok) => done(ok !== false && ok !== null));
        };
        const [name, source] = [g.name(id), g.name(from.source)];
        const others = g.basedOn(from.source, true).filter((p) => p !== from.owner && !g.echo(p)).length;
        const items: Choice[] = [
          { key: 'here', label: here.label, sub: here.sub, sign: 'write', run: () => answer(here.run) },
          { key: 'base', label: there.label, sub: others ? `and in ${count(others, 'other')} based on it` : `the base of ${g.name(from.owner)}`, sign: 'again', run: () => answer(there.run) },
        ];
        ui.pop(
          anchor ?? beside(),
          <Asking gone={() => !said && done(false)}>
            <Picker title={`${name} comes from ${source}`} placeholder="Where to change it" items={(q) => items.filter((c) => matches(q, c.label))} note={`Only in ${g.name(from.owner)}, it is a version of its own: what you do not change there still comes from ${source}.`} />
          </Asking>,
          { label: 'Where to change it' },
        );
      });
    /** A change of an entry: `run` is told the entry to make it in. Resolves false where nothing was changed. */
    /** What it is a part of in the open document: there by the way it was chosen, where it is drawn more than once. */
    const fromHere = (id: string) => {
      const w = pickedWay.current;
      return fromBase(g, ui.at, id, w && w.id === id && w.doc === docOf(ui.at) ? w.way : undefined);
    };
    const where = (id: string, run: (path: string) => unknown, anchor?: Anchor): Promise<boolean> => {
      const from = fromHere(id);
      const key = from && `${docOf(ui.at)}|${id}`;
      if (!from || inBase.has(key!)) return Promise.resolve(run(from ? inTheBase(g, id) : id)).then((ok) => ok !== false);
      return ask(
        id,
        from,
        anchor,
        {
          label: `Only in ${g.name(from.owner)}`,
          sub: `its own ${g.name(id)}, based on this one`,
          run: async () => {
            const p = await ownWay(from);
            if (!p) return false;
            ui.mark(p);
            return run(p);
          },
        },
        {
          label: `In ${g.name(from.source)}, and everywhere`,
          run: () => {
            inBase.add(key!);
            return run(inTheBase(g, id));
          },
        },
      );
    };
    /** The same for a gesture that opens a window of its own: it is given the gestures that know the entry of the document's own. */
    const whereThen = (id: string, run: (path: string, act: ReturnType<typeof useActions>) => unknown, anchor?: Anchor) =>
      where(
        id,
        async (p) => {
          const act = await knowing(p);
          return act ? run(p, act) : false;
        },
        anchor,
      );
    /** Taking it away: everywhere, or hidden only in the document. */
    const gone = (id: string, anchor: Anchor, remove: (path: string) => unknown): Promise<boolean> => {
      const from = fromHere(id);
      if (!from) return Promise.resolve(remove(id)).then(() => true);
      const last = from.steps.at(-1)!;
      return ask(
        id,
        from,
        anchor,
        {
          label: `Hide it only in ${g.name(from.owner)}`,
          sub: `it stays in ${g.name(from.source)}`,
          run: async () => {
            const owner = await ownWay(from, from.steps.slice(0, -1));
            if (!owner) return false;
            if (last.relation) return edit(`Hid ${g.name(id)} in ${g.name(from.owner)}`, (d) => unlink(d, owner, last.relation!, last.part));
            const act = await knowing(owner);
            return act?.remove(owner === last.owner ? last.part : `${owner}/${last.part.slice(last.part.lastIndexOf('/') + 1)}`, anchor);
          },
        },
        { label: `Delete it in ${g.name(from.source)}, and everywhere`, run: () => remove(inTheBase(g, id)) },
      );
    };
    return { where, whereThen, gone };
  }, [g, ui, edit]);
}

export const isBase = (g: StudioGraph, path: string): boolean => !!g.entry(path)?.abstract || !!g.entry(path)?.locked || g.basedOn(path).length > 0;

/** Who locks a thing that this entry has from its base. */
export function lockedBy(entry: ContentEntry, what: Thing): string | null {
  const l = entry.taken?.locks;
  return ('field' in what ? l?.fields[what.field] : l?.relations[what.relation]?.[what.to]) ?? null;
}

/** Locks one thing for all that is based on the entry. */
export function LockButton({ path, what, label }: { path: string; what: Thing; label: string }) {
  const g = useGraph();
  const b = useBased();
  const on = locks(g, path, what);
  return <IconButton className={on ? 'kept' : undefined} name={on ? 'lock' : 'unlock'} label={on ? `${label}: let those based on it change it` : `${label}: lock it for those based on it`} pressed={on} onClick={(e) => b.lock(anchorOf(e.currentTarget), path, what, 'field' in what ? lower(label) : label)} />;
}

/** Under a value: the entry it comes from, or the way back to that of the base. */
export function Origin({ entry, field, label }: { entry: ContentEntry; field: string; label: string }) {
  const g = useGraph();
  const ui = useUi();
  const b = useBased();
  const { path } = entry;
  const base = g.base(path);
  if (!base || alwaysOwn(g.mm, entry.type).has(field)) return null;
  const by = lockedBy(entry, { field });
  const from = entry.taken?.fields[field];
  if (from) {
    return (
      <p className="orig">
        {by && <Sign name="lock" />}
        {by ? 'locked by ' : 'from '}
        <button type="button" className="lk" onClick={() => ui.open(by ?? from)}>
          {g.name(by ?? from)}
        </button>
      </p>
    );
  }
  const theirs = g.entry(base)!;
  if (field === 'body' ? !theirs.body.trim() || !entry.body.trim() : !filled(theirs.fields[field]) || !filled(entry.fields[field])) return null;
  return (
    <p className="orig">
      <button type="button" className="lk" onClick={() => b.back(path, { field }, lower(label))}>
        <Sign name="undo" />
        Back to that of {g.name(base)}
      </button>
    </p>
  );
}

/** The name an entry keeps what it says of its base's parts under, for one group: the relation, or the containment for what it holds. */
export const keptAs = (g: StudioGraph, group: NodeGroup): string | null => (group.way === 'kids' ? (g.holding()?.name ?? null) : group.way === 'out' ? group.relation : null);

/** What taking away an entry does that its owner has from its base: it is hidden there. Null: it is no such entry, and is deleted. */
export function hides(g: StudioGraph, id: string): string | null {
  const owner = g.standsIn(id);
  return owner && `Hide ${g.name(id)} in ${g.name(owner)}${g.echo(id) ? '' : ', and drop what differs here'}`;
}

/** The base's target that one of the entry's own stands in place of. */
export function standsFor(g: StudioGraph, owner: string, group: NodeGroup, id: string): string | null {
  const base = g.base(owner);
  if (group.way === 'kids') return g.standsIn(id) === owner && !g.echo(id) ? g.base(id) : null;
  if (!base || !group.relation || g.cameFrom(owner, group.relation, id)) return null;
  const theirs = g.given(owner, group.relation);
  if (!group.many) return theirs[0] ?? null;
  const said = Object.entries(g.entry(owner)!.overrides?.[group.relation]?.replace ?? {}).find(([, own]) => own === id)?.[0];
  return said ?? (theirs.includes(id) ? id : null);
}

/** Targets of the base that are hidden in an entry. */
export function Hidden({ owner, group }: { owner: string; group: NodeGroup }) {
  const g = useGraph();
  const b = useBased();
  const relation = keptAs(g, group);
  if (!g.base(owner) || !relation) return null;
  const theirs = g.given(owner, relation);
  const list = (g.entry(owner)!.overrides?.[relation]?.hide ?? []).filter((p) => theirs.includes(p) && !group.ids.includes(p));
  // Of one only, what stands there is in its place.
  if (!list.length || (!group.many && group.ids.length)) return null;
  return (
    <ul className="links hidden-here" aria-label="Hidden here">
      {list.map((p) => (
        <li key={p}>
          <span className="row">
            <Tile look={g.look(p)} />
            <span className="tx">{g.name(p)}</span>
            <small>hidden here</small>
          </span>
          <IconButton className="kept" name="undo" label={`Show ${g.name(p)} again`} onClick={() => b.back(owner, { relation, to: p }, `${g.name(p)} shown again,`)} />
        </li>
      ))}
    </ul>
  );
}

/** Where a part was reached through an entry that has it from its base: it can be changed for that one alone. */
export function OnlyThere({ path }: { path: string }) {
  const g = useGraph();
  const ui = useUi();
  const b = useBased();
  const doc = ui.at.path.at(-1);
  if (!doc || doc === path || !g.entries.has(doc)) return null;
  const owner = wayTo(g, [doc], path).at(-2);
  const entry = owner ? g.entry(owner) : undefined;
  const [relation] = Object.entries(entry?.taken?.relations ?? {}).find(([, x]) => x[path]) ?? [];
  if (!entry || !relation || lockedBy(entry, { relation, to: path })) return null;
  return (
    <button type="button" className="chip" title={`${g.name(entry.path)} gets one of its own, based on this one`} onClick={() => b.here(entry.path, relation, path)}>
      <Sign name="write" />
      Change it only in {g.name(entry.path)}
    </button>
  );
}

/** The part of the details that says what an entry is based on, and what is based on it. */
export function useBasePart(entry: ContentEntry): Part {
  const g = useGraph();
  const ui = useUi();
  const act = useActions();
  const b = useBased();
  const { path } = entry;
  const base = g.base(path);
  const on = g.basedOn(path);
  /** What stands in place of another is called as that is: then whose it is tells them apart. */
  const whose = (p: string) => {
    const owner = g.name(p) === g.name(path) ? ownerOf(g.entries, g.mm, p) : null;
    return owner ? `in ${g.name(owner)}` : '';
  };
  const row = (p: string, tool?: ReactNode) => (
    <li key={p}>
      <button type="button" className="row" onClick={() => ui.open(p)}>
        <Tile look={g.look(p)} />
        <span className="tx">{g.name(p)}</span>
        <small>{g.entry(p)!.abstract ? 'prototype' : whose(p)}</small>
      </button>
      {tool}
    </li>
  );
  const kind = lower(g.label(entry.type));
  return {
    key: 'Base',
    name: 'Base',
    sum: [base ? `on ${g.name(base)}` : '', on.length ? `for ${on.length}` : '', entry.abstract ? 'prototype' : ''].filter(Boolean).join(', ') || 'None',
    body: (
      <>
        {base ? (
          <>
            <p className="pad note">What is not said here comes from</p>
            <ul className="links">{row(base, <IconButton name="x" label={`Not based on ${g.name(base)}: it keeps all that it has`} onClick={() => b.alone(path)} />)}</ul>
          </>
        ) : (
          !on.length && <p className="pad note">It can take all it does not say itself from another {kind}, and others can be based on it.</p>
        )}
        {on.length > 0 && (
          <>
            <p className="pad note">Based on it, {on.length === 1 ? 'and gets' : 'and get'} each change of it</p>
            <ul className="links">{on.map((p) => row(p))}</ul>
          </>
        )}
        <div className="pad">
          <div className="more">
            <button type="button" className="chip" onClick={(e) => act.newBasedOn(anchorOf(e.currentTarget), path)}>
              <Sign name="plus" />
              New {kind} based on it
            </button>
            <button type="button" className="chip" onClick={(e) => b.baseOn(anchorOf(e.currentTarget), path)}>
              {base ? 'Base it on another…' : 'Base it on…'}
            </button>
            <button type="button" className="chip" aria-pressed={!!entry.abstract} title={entry.abstract ? 'Applications do not get it. Click to make it an ordinary entry again.' : 'Make it a pattern for others: they are based on it, and applications do not get it'} onClick={(e) => act.prototype(anchorOf(e.currentTarget), path, !entry.abstract)}>
              Prototype
            </button>
          </div>
        </div>
      </>
    ),
  };
}

/** In the line under its name: what it is based on, and how many a change of it shows in. */
export function BaseNote({ entry }: { entry: ContentEntry }) {
  const g = useGraph();
  const ui = useUi();
  const base = g.base(entry.path);
  /** Held because the base of its owner holds it: whose that is says more than its name, which is the same. */
  const theirs = base && g.standsIn(entry.path) ? ownerOf(g.entries, g.mm, base) : null;
  const n = g.basedOn(entry.path, true).length;
  return (
    <>
      {base && (
        <>
          {theirs ? (entry.echo ? ', as in ' : ', based on that of ') : ', based on '}
          <button type="button" className="lk" onClick={() => ui.open(base)}>
            {g.name(theirs ?? base)}
          </button>
        </>
      )}
      {entry.abstract && ', prototype'}
      {n > 0 && `. A change shows in ${n === 1 ? 'the one' : `the ${count(n, 'entry')}`} based on it`}
    </>
  );
}
