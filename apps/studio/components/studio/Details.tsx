'use client';
/**
 * What is chosen, and the one place where it is edited: an entry, a type or
 * a view. Who it is stands on top; the rest is an accordion with one section
 * open, each folded one saying in short what is in it. In a change it is
 * what was and what is, and nothing is edited.
 */
import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from 'react';
import { ancestorsOf, isStepView, type ContentEntry, type Field, type FieldValue, type Finding, type ViewDefinition } from '@foligraph/core';
import { bodyText, shortDate } from '@/lib/studio/content';
import { slugOf } from '@/lib/studio/create';
import { moveTo, removeView, saveView, setBody, setEdgeProp, setField, unlink } from '@/lib/studio/edits';
import { fold } from '@/lib/studio/frame';
import { edgeText, libraryNode, refOf, typeNode, type NodeGroup } from '@/lib/studio/graph';
import { docOf, viewNode, viewOf } from '@/lib/studio/place';
import { useGraph, useStudio } from '@/lib/studio/session';
import { asSteps, viewName, viewTitle } from '@/lib/studio/views';
import { count, human, lower, plural } from '@/lib/studio/words';
import { AssetImage } from '../AssetImage';
import { IconButton } from '../Frame';
import { Accordion, type Part } from './Accordion';
import { FIELD_KINDS, kindLabel, useActions } from './actions';
import { BaseNote, Hidden, hides, isBase, keptAs, LockButton, lockedBy, OnlyThere, Origin, standsFor, useBased, useBasePart, useWhere } from './Based';
import { Differences, Values } from './Differences';
import { Editable } from './Editable';
import { LinkSettings } from './LinkSettings';
import { Says } from './Says';
import { markWhole, Sign, Tile } from './Glyph';
import { matches, Picker } from './Picker';
import { PicturePicker } from './PicturePicker';
import { Recipe, rulesIn } from './Recipe';
import { TextDialog } from './TextDialog';
import { anchorOf, linksSection, NAME, useUi } from './Ui';
import { Value } from './Value';

const filled = (v: unknown) => v !== undefined && v !== null && v !== '';

export function Details({ open }: { open: boolean }) {
  const { g, views } = useStudio();
  const ui = useUi();
  const { chosen, setFrame } = ui;
  const view = chosen ? viewOf(chosen) : null;
  const ref = chosen && !view ? refOf(chosen) : null;
  const entry = g && ref?.kind === 'entry' ? g.entry(ref.path) : undefined;
  const doc = docOf(ui.at);
  const from = viewOf(doc);

  // With every section folded, the next thing chosen opens its first one again.
  useEffect(() => setFrame((f) => (f.section === '' ? { ...f, section: null } : f)), [chosen, setFrame]);

  return (
    <aside className="right" aria-label="Details" hidden={!open}>
      <div className="ph">
        <h2>Details</h2>
        <span className="sp" />
        <IconButton name="x" label="Fold away (⌘I)" onClick={() => setFrame((f) => fold(f, 'right', false))} />
      </div>
      {from && chosen !== doc && views[from] && (
        <button type="button" className="back" onClick={() => ui.mark(null)}>
          <Sign name="back" />
          <span>Filter of {viewTitle(views[from]!)}</span>
        </button>
      )}
      {ui.change ? (
        <Differences key={chosen} change={ui.change} id={chosen} />
      ) : !g || !chosen ? (
        <p className="pad note">Choose an entry, a type or a view. It is edited here.</p>
      ) : view && views[view] ? (
        <ViewDetails key={chosen} view={views[view]!} />
      ) : entry ? (
        <EntryDetails key={chosen} entry={entry} />
      ) : ref?.kind === 'type' && g.mm.types[ref.name] ? (
        <TypeDetails key={chosen} type={ref.name} />
      ) : ref && g.has(chosen) ? (
        <ShelfDetails key={chosen} id={chosen} />
      ) : null}
    </aside>
  );
}

/** A field the checks or a new node ask for takes the focus, once its section is open. */
function useTakenUp(nameField: string | null) {
  const ref = useRef<HTMLDivElement>(null);
  const { fixing, setFixing } = useUi();
  useEffect(() => {
    if (!fixing) return;
    const t = setTimeout(() => {
      const el = ref.current?.querySelector<HTMLElement>(`[data-f="${CSS.escape(fixing === nameField ? NAME : fixing)}"] :is(.ed, input, select, button)`);
      el?.scrollIntoView({ block: 'nearest' });
      el?.focus();
      if (fixing === NAME && el) getSelection()?.selectAllChildren(el);
      setFixing(null);
    }, 60);
    return () => clearTimeout(t);
  }, [fixing, setFixing, nameField]);
  return ref;
}

// ---------- an entry ----------

function EntryDetails({ entry }: { entry: ContentEntry }) {
  const g = useGraph();
  const ui = useUi();
  const act = useActions();
  const { edit } = useStudio();
  const { where, whereThen, gone } = useWhere();
  const [opened, setOpened] = useState<string | null>(null);
  const [writing, setWriting] = useState(false);
  const { path, type } = entry;
  const look = g.look(path);
  const title = g.titleField(type);
  const box = useTakenUp(title);
  const all = g.fields(type);
  const plain = all.filter((f) => f.name !== title && !f.condition);
  const picture = plain.find((f) => f.type === 'asset' && !f.many && entry.fields[f.name] === look.picture && look.picture);
  const rest = plain.filter((f) => f !== picture);
  const shown = rest.filter((f) => filled(entry.fields[f.name]) || f.required || opened === f.name);
  const empty = rest.filter((f) => !shown.includes(f));
  const conditions = g.conditions(path);
  const places = g.wholes(path).length;
  const basePart = useBasePart(entry);
  const locking = isBase(g, path);
  const from = (f: Field) => entry.taken?.fields[f.name];
  const said = ui.findings.get(path) ?? [];
  const about = (f: Field) => said.filter((x) => x.field === f.name && !x.relation);
  const onLink = (relation: string | null) => said.filter((x) => x.relation && x.relation === relation);
  const placed = new Set([...all.flatMap(about), ...said.filter((x) => x.relation || x.field === 'body')]);
  // Whose folder it is in is said of itself, not of one of its links.
  const folder = g.holding()?.name;
  const loose = said.filter((x) => !placed.has(x) || (x.relation && x.relation === folder));

  const save = (f: Field) => (v: FieldValue | undefined) => where(path, (p) => edit(`Changed ${lower(g.fieldLabel(f))} of ${look.name}`, (d) => setField(d, p, f.name, v)));
  const text = entry.body.trim();
  const textLocked = !!entry.taken?.fields.body && !!lockedBy(entry, { field: 'body' });
  const saveText = (t: string) => where(path, (p) => edit(`Changed the text of ${look.name}`, (d) => setBody(d, p, t)));

  const line = (f: Field) => (
    <div key={f.name} className="f1" data-f={f.name}>
      <span className="l" title={f.description}>
        {g.fieldLabel(f)}
        {locking && !lockedBy(entry, { field: f.name }) && filled(entry.fields[f.name]) && <LockButton path={path} what={{ field: f.name }} label={g.fieldLabel(f)} />}
      </span>
      <div className={from(f) ? 'v took' : 'v'}>
        {from(f) && lockedBy(entry, { field: f.name }) ? (
          <div className="fixed">
            <Values f={f} was={undefined} is={entry.fields[f.name]} model={false} alone />
          </div>
        ) : (
          <Value field={f} label={g.fieldLabel(f)} value={entry.fields[f.name]} autoFocus={opened === f.name} save={save(f)} />
        )}
        <Origin entry={entry} field={f.name} label={g.fieldLabel(f)} />
        <Says list={about(f)} />
      </div>
    </div>
  );

  const parts: Part[] = [];
  if (rest.length) {
    parts.push({
      key: 'Fields',
      name: 'Fields',
      sum: shown.length || 'None yet',
      bad: shown.flatMap(about).length,
      body: (
        <div className="pad">
          {shown.length > 0 && <div className="fl">{shown.map(line)}</div>}
          {empty.length > 0 && (
            <div className="more">
              {empty.map((f) => (
                <button
                  key={f.name}
                  type="button"
                  className="chip"
                  title={f.description}
                  onClick={(e) => {
                    if (f.type === 'boolean') void save(f)(true);
                    else if (f.type === 'asset' && !f.many) ui.pop(anchorOf(e.currentTarget), <PicturePicker label={g.fieldLabel(f)} value="" onPick={save(f)} />);
                    else setOpened(f.name);
                  }}
                >
                  <Sign name="plus" />
                  {g.fieldLabel(f)}
                </button>
              ))}
            </div>
          )}
        </div>
      ),
    });
  }
  parts.push({
    key: 'Text',
    name: 'Text',
    sum: bodyText(entry) || 'None',
    tools: (
      <>
        {locking && text && !textLocked && <LockButton path={path} what={{ field: 'body' }} label="Text" />}
        {!textLocked && <IconButton name="write" label="Write with a preview" onClick={() => setWriting(true)} />}
      </>
    ),
    body: (
      <div className={`pad text${entry.taken?.fields.body ? ' took' : ''}`} data-f="body">
        <Editable as="div" multiline value={text} label="Text" placeholder="Write here" onSave={saveText} readOnly={textLocked} />
        <Origin entry={entry} field="body" label="The text" />
        <Says list={said.filter((x) => x.field === 'body')} />
      </div>
    ),
  });
  if (g.limits(type).length || all.some((f) => f.condition)) {
    parts.push({
      key: 'Who sees it',
      name: 'Who sees it',
      sum: conditions.length ? count(conditions.length, 'limit') : 'Everyone',
      bad: all.filter((f) => f.condition).flatMap(about).length + g.limits(type).flatMap((r) => onLink(r.name)).length,
      body: <WhoSees entry={entry} save={save} says={[...all.filter((f) => f.condition).flatMap(about), ...g.limits(type).flatMap((r) => onLink(r.name))]} />,
    });
  }
  const groups = g.groups(path).filter((x) => !x.base && (x.way !== 'in' || x.ids.length));
  for (const x of [...groups.filter((y) => y.way !== 'in'), ...groups.filter((y) => y.way === 'in')]) parts.push(linksPart(path, x, g.name(path), onLink(x.way === 'out' ? x.relation : null), whereThen, g));
  parts.push(basePart);

  return (
    <>
      <div className="acc-top" ref={box}>
        {picture && (
          <button type="button" className="hero" aria-label={`Change ${lower(g.fieldLabel(picture))}`} title="Change the picture" onLoadCapture={markWhole} onClick={(e) => ui.pop(anchorOf(e.currentTarget), <PicturePicker label={g.fieldLabel(picture)} value={look.picture!} onPick={save(picture)} />)}>
            <AssetImage name={look.picture} />
          </button>
        )}
        <div className="who">
          {!picture && <Tile look={look} plain big />}
          <div data-f={NAME}>
            {title ? (
              <Editable
                as="h2"
                value={String(entry.fields[title] ?? '')}
                label="Name"
                autoFocus={ui.fresh === path}
                onSave={(t) => (ui.setFresh(null), where(path, (p) => edit(`Renamed ${look.name} to ${t || 'nothing'}`, (d) => setField(d, p, title, t || undefined))))}
              />
            ) : (
              <h2>{look.name}</h2>
            )}
            <p className="note">
              <button type="button" className="lk" title="Its type, in the model" onClick={() => ui.open(typeNode(type))}>
                {look.sub}
              </button>
              {places > 1 && `, shared by ${places}: a change shows in each`}
              <BaseNote entry={entry} />
            </p>
            <OnlyThere path={path} />
            <Says list={[...all.filter((f) => f.name === title).flatMap(about), ...loose]} />
          </div>
        </div>
        <Accordion parts={parts} />
      </div>
      <div className="foot">
        <button type="button" className="chip" title={`Kept in ${path}`} onClick={(e) => ui.pop(anchorOf(e.currentTarget), <Place path={path} />)}>
          <Sign name="folder" />
          {path.slice(path.lastIndexOf('/') + 1)}
        </button>
        {act.belonging(path).map((x) => (
          <button key={x.label} type="button" className="chip" title={x.title} onClick={(e) => x.run(anchorOf(e.currentTarget))}>
            {x.label}
          </button>
        ))}
        <span className="sp" />
        {hides(g, path) ? (
          <button type="button" className="chip bad" title={hides(g, path)!} onClick={() => act.remove(path)}>
            <Sign name="x" />
            Hide
          </button>
        ) : (
          <button type="button" className="chip bad" onClick={(e) => {
            const at = anchorOf(e.currentTarget);
            void gone(path, at, (p) => act.remove(p, at));
          }}>
            <Sign name="trash" />
            Delete
          </button>
        )}
      </div>
      {writing && <TextDialog title={look.name} value={entry.body} onClose={() => setWriting(false)} onSave={saveText} />}
    </>
  );
}

const DAY = 864e5;
/** Its limits, those of one kind together; two dates as a stretch of time, with today on it. */
function WhoSees({ entry, save, says }: { entry: ContentEntry; save: (f: Field) => (v: FieldValue | undefined) => unknown; says: Finding[] }) {
  const g = useGraph();
  const { edit } = useStudio();
  const { where, whereThen } = useWhere();
  const { path, type } = entry;
  const name = g.name(path);
  const conditions = g.conditions(path);
  const dates = g
    .fields(type)
    .filter((f) => f.condition && (f.type === 'date' || f.type === 'datetime') && filled(entry.fields[f.name]))
    .map((f) => ({ f, at: Date.parse(String(entry.fields[f.name])) }))
    .sort((a, b) => a.at - b.at);
  const kinds = new Map<string, typeof conditions>();
  for (const c of conditions) {
    if ('field' in c && dates.some((d) => d.f.name === c.field)) continue;
    const kind = 'relation' in c ? g.relationLabel(g.mm.relations[c.relation]!) : g.fieldLabel(g.fields(type).find((f) => f.name === c.field)!);
    kinds.set(kind, [...(kinds.get(kind) ?? []), c]);
  }
  const valueOf = (c: (typeof conditions)[number]) => {
    if ('relation' in c) return g.name(c.to);
    const v = entry.fields[c.field];
    return v === true ? 'Yes' : v === false ? 'No' : (Array.isArray(v) ? v : [v]).map((x) => human(String(x))).join(', ');
  };
  let span: ReactNode = null;
  const [a, z] = dates;
  if (dates.length === 2 && a && z && Number.isFinite(a.at) && Number.isFinite(z.at)) {
    const now = Date.now();
    const [from, to] = [Math.min(a.at, now), Math.max(z.at, now)];
    const pos = (x: number) => 2 + (96 * (x - from)) / (to - from || 1);
    /** As its field shows it: a time in the reader's own zone. */
    const day = (d: typeof a) => (d.f.type === 'datetime' ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(d.at) : shortDate(String(entry.fields[d.f.name])));
    const left = (x: number) => count(Math.max(1, Math.ceil(x / DAY)), 'day');
    span = (
      <div className="span">
        <b>{now < a.at ? `Starts in ${left(a.at - now)}` : now > z.at ? 'Over' : `Shown now, ${left(z.at - now)} left`}</b>
        <div className="track" aria-hidden="true">
          <i style={{ left: `${pos(a.at)}%`, width: `${pos(z.at) - pos(a.at)}%` }} />
          <u style={{ left: `${pos(now)}%` }} title="Today" />
        </div>
        <div className="ends" aria-hidden="true">
          <span>{day(a)}</span>
          <span>{day(z)}</span>
        </div>
      </div>
    );
  }
  return (
    <div className="pad">
      {!conditions.length && <p className="note">Everyone, always.</p>}
      {span}
      {dates.length > 0 && (
        <div className="fl">
          {dates.map(({ f }) => (
            <div key={f.name} className="f1" data-f={f.name}>
              <span className="l">{g.fieldLabel(f)}</span>
              <div className="v line">
                <Value field={f} label={g.fieldLabel(f)} value={entry.fields[f.name]} save={save(f)} />
                <Origin entry={entry} field={f.name} label={g.fieldLabel(f)} />
                {!entry.taken?.fields[f.name] && <IconButton name="x" label={`No ${lower(g.fieldLabel(f))}`} onClick={() => void where(path, (p) => edit(`${name}: no ${lower(g.fieldLabel(f))}`, (d) => setField(d, p, f.name, undefined)))} />}
              </div>
            </div>
          ))}
        </div>
      )}
      {[...kinds].map(([kind, list]) => (
        <div key={kind} className="cond">
          <span>{kind}</span>
          <div>
            {list.map((c) => (
              <span key={c.text} className="chip">
                {valueOf(c)}
                {'field' in c && entry.taken?.fields[c.field] ? <small>from {g.name(entry.taken.fields[c.field]!)}</small> : <button type="button" aria-label={`Remove: ${c.text}`} title="Remove" onClick={() => void where(path, (p) => edit(`${name}: no longer ${lower(c.text)}`, (d) => ('relation' in c ? unlink(d, p, c.relation, c.to) : setField(d, p, c.field, undefined))))}>
                  <Sign name="x" />
                </button>}
              </span>
            ))}
          </div>
        </div>
      ))}
      <Says list={says} />
      <div className="more">
        <button type="button" className="chip" onClick={(e) => {
            const at = anchorOf(e.currentTarget);
            void whereThen(path, (p, act) => act.limit(at, p), at);
          }}>
          <Sign name="plus" />
          Limit
        </button>
      </div>
    </div>
  );
}

/** Where an entry is kept: its address in the repository, renamed here with every link to it. */
function Place({ path }: { path: string }) {
  const ui = useUi();
  const g = useGraph();
  const act = useActions();
  const parent = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
  const old = path.slice(parent ? parent.length + 1 : 0);
  const [name, setName] = useState(old);
  const slug = slugOf(name);
  const taken = slug !== old && g.entries.has(parent ? `${parent}/${slug}` : slug);
  return (
    <form
      className="small-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!slug || taken) return;
        ui.pop(null);
        if (slug === old) return;
        act.relocate(path, `Keeps ${g.name(path)} as ${slug}`, (d) => moveTo(d, path, parent, slug));
      }}
    >
      <h4>Kept in {parent ? `${parent}/` : 'the content folder'}</h4>
      <input value={name} onChange={(e) => setName(e.target.value)} aria-label="Folder name" spellCheck={false} autoFocus />
      <p>{taken ? 'That name is taken.' : 'Its address for apps. Links to it and views that start at it follow.'}</p>
      <div className="pop-foot">
        <button type="submit" className="btn primary" disabled={!slug || taken || slug === old}>
          Rename
        </button>
      </div>
    </form>
  );
}

// ---------- the groups of a node ----------

function linksPart(owner: string, x: NodeGroup, name: string, says: Finding[], whereThen: ReturnType<typeof useWhere>['whereThen'], g: ReturnType<typeof useGraph>): Part {
  const [only] = x.ids;
  const addable = x.way !== 'in' && x.can.length > 0 && (x.many || !x.ids.length);
  return {
    key: linksSection(x.key),
    name: x.label,
    sum: x.ids.length === 1 ? g.look(only!).name : x.ids.length || (x.note === 'anything' ? 'Anything' : 'None'),
    bad: says.length,
    tools: addable && (
      <IconButton name="plus" label={x.way === 'types' ? `New in ${lower(x.label)}` : `Add to ${name}: ${lower(x.label)}`} onClick={(e) => {
        const at = anchorOf(e.currentTarget);
        void whereThen(owner, (p, act) => act.add(at, p, x), at);
      }} />
    ),
    body: (
      <>
        {says.length > 0 && (
          <div className="pad">
            <Says list={says} />
          </div>
        )}
        <Links owner={owner} group={x} />
        {refOf(owner).kind === 'entry' && <Hidden owner={owner} group={x} />}
      </>
    ),
  };
}

const CUT = 60;
let held: { owner: string; key: string; id: string; index: number } | null = null;

function Links({ owner, group }: { owner: string; group: NodeGroup }) {
  const g = useGraph();
  const ui = useUi();
  const act = useActions();
  const { edit } = useStudio();
  const [over, setOver] = useState<number | null>(null);
  const [more, setMore] = useState(CUT);
  const entry = refOf(owner).kind === 'entry';
  const based = useBased();
  const { where, whereThen } = useWhere();
  const self = entry ? g.entry(owner) : undefined;
  const locking = entry && group.way === 'out' && isBase(g, owner);
  const ids = group.ids.slice(0, more);
  const sortable = entry && group.many && group.ids.length > 1 && (group.way === 'out' || group.way === 'kids');
  const removable = entry && group.way === 'out' && !(group.required && group.ids.length === 1);
  const props = entry && group.way === 'out' ? (g.mm.relations[group.relation!]?.props ?? []) : [];
  /** What is said on the link: a badge, a date. */
  const said = (id: string) => (props.length ? edgeText(g.edge(owner, group.relation!, id)?.props) : '');
  const droppable = () => sortable && held?.owner === owner && held.key === group.key;
  const drop = (e: DragEvent) => {
    e.preventDefault();
    const [d, index] = [held, over];
    held = null;
    setOver(null);
    if (d && index !== null && index !== d.index && index !== d.index + 1) void whereThen(owner, (p, a) => a.move(p, group, d.id, d.index < index ? index - 1 : index));
  };
  const onKey = (e: KeyboardEvent, id: string, i: number) => {
    if (!sortable || !e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const to = i + (e.key === 'ArrowUp' ? -1 : 1);
    if (to >= 0 && to < group.ids.length) void whereThen(owner, (p, a) => a.move(p, group, id, to));
  };
  if (!ids.length) return <p className="pad note">{group.note === 'anything' ? 'It may link to anything.' : 'Nothing yet.'}</p>;
  return (
    <>
      <ul className="links" onDrop={(e) => droppable() && drop(e)}>
        {ids.map((id, i) => {
          const look = g.look(id);
          const kid = group.way === 'kids';
          const what = { relation: group.relation!, to: id };
          const came = entry ? g.cameFrom(owner, group.relation, id) : null;
          const stands = entry && (kid || group.way === 'out') ? standsFor(g, owner, group, id) : null;
          const by = came && self ? lockedBy(self, what) : null;
          /** What has a place of the base stands where the base has it. */
          const free = sortable && !came && !stands;
          const note = [said(id), came ? (by ? `locked by ${g.name(by)}` : `from ${g.name(came)}`) : stands && stands !== id ? (g.base(id) === stands ? 'changed here' : `instead of ${g.name(stands)}`) : ''].filter(Boolean).join(', ');
          return (
            <li
              key={id}
              className={`${over === i ? 'over ' : over === i + 1 && i === ids.length - 1 ? 'over-end ' : ''}${came ? 'took' : ''}` || undefined}
              draggable={free}
              onDragStart={(e) => {
                held = { owner, key: group.key, id, index: i };
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', look.name);
              }}
              onDragEnd={() => ((held = null), setOver(null))}
              onDragOver={(e) => {
                if (!droppable()) return;
                e.preventDefault();
                const b = e.currentTarget.getBoundingClientRect();
                setOver(i + (e.clientY > b.top + b.height / 2 ? 1 : 0));
              }}
            >
              <button type="button" className="row" onClick={() => ui.open(id)} onKeyDown={(e) => free && onKey(e, id, i)} title={free ? 'Drag it, or hold Alt and press an arrow key, to change the order' : undefined}>
                <Tile look={look} />
                <span className="tx">{look.name}</span>
                {ui.findings.get(id)?.some((f) => f.severity === 'error') && <small className="dot" role="img" aria-label="Has an error" />}
                <small>{group.subs ? group.subs[id] : note}</small>
              </button>
              {by && <span className="ib kept"><Sign name="lock" label="Locked" /></span>}
              {locking && !by && <LockButton path={owner} what={what} label={look.name} />}
              {came && !by && !kid && <IconButton name="write" label={`Change ${look.name} only in ${g.name(owner)}, or put another in its place`} onClick={(e) => based.more(anchorOf(e.currentTarget), owner, group, id)} />}
              {stands && <IconButton name="undo" label={stands === id || kid ? `${look.name} as in ${g.name(g.base(owner)!)}` : `Back to ${g.name(stands)}`} onClick={() => based.back(owner, { relation: keptAs(g, group)!, to: stands }, g.name(stands))} />}
              {props.length > 0 && !by && (
                <IconButton
                  name="more"
                  label={`On the link to ${look.name}: ${props.map((p) => lower(g.fieldLabel(p))).join(', ')}`}
                  onClick={(e) =>
                    ui.pop(anchorOf(e.currentTarget), <LinkSettings path={owner} relation={group.relation!} to={id} save={(f, v) => where(owner, (p) => edit(`${look.name} in ${g.name(owner)}: ${lower(g.fieldLabel(f))}`, (d) => setEdgeProp(d, p, group.relation!, id, f.name, v)))} />)
                  }
                />
              )}
              {kid && (came || stands) && <IconButton name="x" label={hides(g, id)!} onClick={() => act.remove(id)} />}
              {removable && !by && <IconButton name="x" label={came ? `Hide ${look.name} in ${g.name(owner)}` : `Take out ${look.name}`} onClick={(e) => void whereThen(owner, (p, a) => a.cut(p, group, id), anchorOf(e.currentTarget))} />}
            </li>
          );
        })}
      </ul>
      {group.ids.length > more && (
        <button type="button" className="row lk" onClick={() => setMore(more + 200)}>
          <span className="tx">Show {Math.min(200, group.ids.length - more)} more of {group.ids.length}</span>
        </button>
      )}
    </>
  );
}

// ---------- a type ----------

/** What a type is, to be read: it is edited on the graph of the model. */
function TypeDetails({ type }: { type: string }) {
  const g = useGraph();
  const { whereThen } = useWhere();
  const ui = useUi();
  const act = useActions();
  const t = g.mm.types[type]!;
  const id = typeNode(type);
  const look = g.look(id);
  const n = g.of(type).length;
  const fields = g.fields(type);
  const from = (f: Field) => [type, ...ancestorsOf(g.mm, type)].find((x) => g.mm.types[x]?.fields.some((o) => o.name === f.name))!;
  const parts: Part[] = [
    {
      key: 'Attributes',
      name: 'Attributes',
      sum: fields.length || 'None',
      body: (
        <ul className="fields">
          {fields.map((f) => (
            <li key={f.name} className={from(f) === type ? 'read' : 'read taken'}>
              <span>{g.fieldLabel(f)}</span>
              <small>{[lower(kindLabel(f.type)), f.required && 'needed', from(f) !== type && `from ${lower(g.label(from(f)))}`].filter(Boolean).join(', ')}</small>
            </li>
          ))}
          {!fields.length && <li className="note">It has none yet.</li>}
        </ul>
      ),
    },
    ...g.groups(id).map((x) => linksPart(id, x, look.name, [], whereThen, g)),
  ];
  return (
    <>
      <div className="acc-top">
        <div className="who">
          <Tile look={look} big />
          <div>
            <h2>{look.name}</h2>
            <p className="note">
              {t.extends ? `A kind of ${lower(g.label(t.extends))}` : t.abstract ? 'A base for others' : 'Type'},{' '}
              {n ? (
                <button type="button" className="lk" onClick={() => ui.open(libraryNode(type))}>
                  {count(n, 'entry')}
                </button>
              ) : (
                'no entries yet'
              )}
            </p>
            <Says list={ui.findings.get(id) ?? []} />
          </div>
        </div>
        {t.description && <p className="pad note about">{t.description}</p>}
        <Accordion parts={parts} />
      </div>
      <div className="foot">
        <button type="button" className="chip" onClick={() => ui.build(type)}>
          <Sign name="graph" />
          Edit on the graph
        </button>
      </div>
    </>
  );
}

// ---------- a view ----------

function ViewDetails({ view: stored }: { view: ViewDefinition }) {
  const g = useGraph();
  const ui = useUi();
  const act = useActions();
  const { edit, views, walks } = useStudio();
  const box = useTakenUp(null);
  const view = asSteps(stored, g);
  const walk = walks[view.name];
  const title = viewTitle(view);
  const id = viewNode(view.name);

  const rename = async (t: string) => {
    const isNew = ui.fresh === id;
    ui.setFresh(null);
    if (!t) return false;
    if (!isNew) return edit(`${title}: renamed to ${t}`, (d) => saveView(d, { ...view, title: t }));
    // Not used by anyone yet: its file gets the name too.
    const { [view.name]: _self, ...others } = views;
    const name = viewName(others, t);
    const ok = await edit(`Named the view ${t}`, async (d) => {
      if (name !== view.name) await removeView(d, view.name);
      await saveView(d, { ...view, name, title: t });
    });
    if (ok) ui.go({ view: name }, { replace: true });
    return ok;
  };

  const kinds = new Map<string, number>();
  for (const p of walk?.entries ?? []) {
    const type = g.entry(p)?.type;
    if (type && !g.files(type)) kinds.set(type, (kinds.get(type) ?? 0) + 1);
  }
  const parts: Part[] = [
    ...(walk
      ? [
          {
            key: 'Filter',
            name: 'Filter',
            sum: rulesIn(view),
            body: (
              <>
                {!isStepView(stored) && <p className="pad note">Written in an older format. It is rewritten as these steps when you change it.</p>}
                <Recipe view={view} walk={walk} />
              </>
            ),
          },
        ]
      : []),
    {
      key: 'What it is for',
      name: 'What it is for',
      sum: view.description ?? '',
      body: (
        <div className="pad text">
          <Editable as="div" multiline value={view.description ?? ''} label="What it is for" placeholder="Say it in a few words" onSave={(t) => edit(`${title}: what it is for`, (d) => saveView(d, { ...view, description: t || undefined }))} />
        </div>
      ),
    },
    {
      key: 'In it',
      name: 'In it',
      sum: [...kinds.values()].reduce((a, b) => a + b, 0) || 'Nothing',
      body: (
        <ul className="links">
          {[...kinds]
            .sort((a, b) => b[1] - a[1])
            .map(([type, n]) => (
              <li key={type} className="row">
                <Tile look={g.look(typeNode(type))} />
                <span className="tx">{plural(g.label(type))}</span>
                <small>{n}</small>
              </li>
            ))}
          {!kinds.size && <li className="pad note">Nothing passes its rules.</li>}
        </ul>
      ),
    },
  ];
  return (
    <>
      <div className="acc-top" ref={box}>
        <div className="who">
          <Tile look={{ hue: 214, glyph: null, letters: '', picture: null }} sign="views" big />
          <div data-f={NAME}>
            <Editable as="h2" value={title} label="Name of the view" autoFocus={ui.fresh === id} onSave={rename} />
            <p className="note">View, {count(walk?.entries.size ?? 0, 'entry')}</p>
            <Says list={ui.findings.get(id) ?? []} />
          </div>
        </div>
        <Accordion parts={parts} />
      </div>
      <div className="foot">
        <span className="sp" />
        <button type="button" className="chip bad" onClick={() => act.deleteView(view.name)}>
          <Sign name="trash" />
          Delete
        </button>
      </div>
    </>
  );
}

// ---------- the shelf of a kind, a group of types ----------

function ShelfDetails({ id }: { id: string }) {
  const g = useGraph();
  const { whereThen } = useWhere();
  const ui = useUi();
  const act = useActions();
  const look = g.look(id);
  const groups = g.groups(id);
  const ref = refOf(id);
  /** The kinds of which there is no entry yet. */
  const others = ref.kind === 'library' ? g.concrete(ref.name).filter((t) => !groups.some((x) => x.can.includes(t))) : [];
  return (
    <div className="acc-top">
      <div className="who">
        <Tile look={look} big />
        <div>
          <h2>{look.name}</h2>
          <p className="note">{look.count !== undefined ? count(look.count, 'entry') : look.sub}</p>
        </div>
      </div>
      <Accordion parts={groups.map((x) => linksPart(id, x, look.name, [], whereThen, g))} />
      {others.length > 0 && (
        <div className="pad">
          <div className="more">
            {others.map((t) => (
              <button key={t} type="button" className="chip" title={`The first ${lower(g.label(t))}`} onClick={(e) => act.add(anchorOf(e.currentTarget), id, { key: t, way: 'types', relation: null, label: plural(g.label(t)), ids: [], part: true, many: true, required: false, can: [t] })}>
                <Sign name="plus" />
                {g.label(t)}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
