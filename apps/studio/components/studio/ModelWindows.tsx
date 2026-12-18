'use client';
/**
 * The small windows in which the model is edited, each opened beside what it
 * is about on the graph: an attribute, a relation, a type.
 */
import { useEffect, type ReactNode } from 'react';
import { arrangeOf, fieldWithRole, heldByPair, isSlot, livesInOwner, type Field, type FieldRole, type RelationType } from '@foligraph/core';
import { slugOf } from '@/lib/studio/create';
import { endName, type Join } from '@/lib/studio/chart';
import { libraryNode, typeNode, type StudioGraph } from '@/lib/studio/graph';
import { changeField, changeRelation, changeType, countOf, extendType, forbidTarget, placesFor, relationName, removeField, setArrange, setCount, setRole, splitsOff, type Count } from '@/lib/studio/model';
import { useGraph, useStudio } from '@/lib/studio/session';
import { count, human, keyOf, lower, some } from '@/lib/studio/words';
import { FIELD_KINDS, kindLabel } from './actions';
import { HowMany } from './AddType';
import { Editable } from './Editable';
import { matches, Picker } from './Picker';
import { Says } from './Says';
import { anchorOf, useUi } from './Ui';
import { Value } from './Value';

function Switch({ label, on, set, hint }: { label: string; on: boolean; set: (on: boolean) => unknown; hint?: string }) {
  return (
    <div className="set">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <button type="button" className="tog" role="switch" aria-checked={on} aria-label={label} onClick={() => void set(!on)} />
    </div>
  );
}
const Line = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="set">
    <span>{label}</span>
    <div>{children}</div>
  </div>
);
const Foot = ({ children, label, run }: { children?: ReactNode; label: string; run: () => unknown }) => {
  const ui = useUi();
  return (
    <div className="pop-foot apart">
      <span>{children}</span>
      <button
        type="button"
        className="btn danger-outline"
        onClick={() => {
          ui.pop(null);
          void run();
        }}
      >
        {label}
      </button>
    </div>
  );
};
/** Says what a window is about as long as it is open, so that it stands out on the graph. */
export function While({ on, children }: { on: () => () => void; children: ReactNode }) {
  useEffect(on, []); // eslint-disable-line react-hooks/exhaustive-deps
  return children;
}

// ---------- an attribute ----------

export function FieldSettings({ type, name }: { type: string; name: string }) {
  const g = useGraph();
  const { editModel } = useStudio();
  const f = g.mm.types[type]?.fields.find((x) => x.name === name);
  if (!f) return null;
  const label = g.fieldLabel(f);
  const whole = g.label(type);
  const set = (text: string, change: Partial<Field>) => editModel(`${label} of ${whole}: ${text}`, (mm) => changeField(mm, type, name, change));
  // A role its base gives to a field of its own is taken.
  const base = g.mm.types[type]!.extends;
  const role = (r: FieldRole, title: string, hint: string, yes: string, no: string) =>
    f.type === 'text' && !f.many && !(base && fieldWithRole(g.mm, base, r)) && <Switch label={title} hint={hint} on={f.role === r} set={(on) => editModel(`${label} of ${whole}: ${on ? yes : no}`, (mm) => setRole(mm, type, name, on ? r : null))} />;
  const filled = g.of(type).filter((p) => g.entry(p)!.fields[name] !== undefined).length;
  return (
    <>
      <div className="pop-name">
        <span>Attribute of {lower(whole)}</span>
        <Editable value={label} label="Its name" onSave={(v) => editModel(`Renamed ${lower(label)} of ${whole}`, (mm) => changeField(mm, type, name, { label: v }))} />
      </div>
      <div className="opts" role="group" aria-label="What it keeps">
        {FIELD_KINDS.map((k) => (
          <button key={k.type} type="button" aria-pressed={f.type === k.type} onClick={() => f.type !== k.type && void editModel(`${whole}: ${lower(label)} is ${lower(kindLabel(k.type))}`, (mm) => changeField(mm, type, name, { type: k.type, ...(k.type === 'select' && !f.options ? { options: ['first', 'second'] } : {}) }))}>
            {k.label}
          </button>
        ))}
      </div>
      <div className="sets-list">
        {f.type === 'select' && (
          <Line label="The list">
            <Value field={{ name: 'options', type: 'text', many: true }} label="the list" value={f.options ?? []} save={(v) => set('its list changed', { options: (v as string[]) ?? [] })} />
          </Line>
        )}
        <Switch label="Needed" hint="Every entry has to have it" on={!!f.required} set={(on) => set(on ? 'needed' : 'not needed', { required: on })} />
        {role('title', 'Names the entry', 'Shown wherever the entry is', 'names the entry', 'no longer names the entry')}
        {role('slug', 'Is its slug', 'Starts as the name of its folder', 'is its slug', 'is no longer its slug')}
        {f.type !== 'boolean' && f.type !== 'json' && <Switch label="More than one" hint="A list of values" on={!!f.many} set={(on) => set(on ? 'a list' : 'one value', { many: on })} />}
        <Switch label="Limits who sees it" hint="A screen, a date: its value is a condition" on={!!f.condition} set={(on) => set(on ? 'limits who sees it' : 'does not limit who sees it', { condition: on })} />
        {f.type === 'text' && (
          <Line label="Longest">
            <Editable value={f.maxLength ? String(f.maxLength) : ''} label="Number of letters" placeholder="any length" onSave={(t) => set(t ? `${t} letters at most` : 'any length', { maxLength: Number(t) || undefined })} />
          </Line>
        )}
        <Line label="What it is for">
          <Editable value={f.description ?? ''} label="What it is for" placeholder="Say it in a few words" onSave={(t) => set('described', { description: t })} />
        </Line>
        <Line label="In the files">
          <code>{f.name}</code>
        </Line>
      </div>
      <Foot label="Delete" run={() => editModel(`Removed ${lower(label)} from ${whole}`, (mm) => removeField(mm, type, name))}>
        {filled ? `Filled in ${count(filled, 'entry')}` : 'Filled in no entry'}
      </Foot>
    </>
  );
}

// ---------- a relation ----------

/** The entries of an end of a relation: of a type, of the types of a group, or all. */
const entriesOf = (g: StudioGraph, end: string): string[] => (end === '*' ? g.all() : end.startsWith('@') ? g.types().filter((t) => g.mm.types[t]!.group === end.slice(1)).flatMap((t) => g.of(t)) : g.of(end));

/** How many links of the content are of a relation, from this end to that one. */
export function usesOf(g: StudioGraph, j: Join): number {
  const [from, to] = [new Set(entriesOf(g, j.from)), new Set(entriesOf(g, j.to))];
  if (!j.relation) return from.size;
  if (g.mm.relations[j.relation]?.kind === 'containment') return [...to].filter((p) => from.has(g.holder(p) ?? '')).length;
  return [...from].reduce((n, p) => n + g.to(p, j.relation!).filter((x) => to.has(x)).length, 0);
}

/** The entries that have more or fewer by a relation than it says. */
function offCount(g: StudioGraph, j: Join): string[] {
  const { many, required } = countOf(g.mm, j.relation!, j.from, j.to);
  const held = g.mm.relations[j.relation!]?.kind === 'containment';
  const has = (p: string) => (held ? (heldByPair(g.entries, g.mm, p).find((x) => x.pair.from.includes(j.from) && x.pair.to.includes(j.to))?.children ?? []) : g.to(p, j.relation!)).length;
  return many && !required ? [] : [...new Set(entriesOf(g, j.from))].filter((p) => (required && !has(p)) || (!many && has(p) > 1));
}

/** `moved`: told when these two are joined by another relation now, so that its window is shown. */
export function RelationSettings({ join, moved }: { join: Join; moved: (to: Join) => void }) {
  const g = useGraph();
  const ui = useUi();
  const { editModel } = useStudio();
  const [from, to] = [endName(g, join.from), endName(g, join.to)];
  const uses = usesOf(g, join);
  if (!join.relation) {
    if (g.mm.types[join.from]?.extends !== join.to) return null;
    return (
      <>
        <div className="says">
          <b>{from}</b> is a kind of <b>{to}</b>
        </div>
        <p>
          It has every attribute and relation of {lower(to)}, and may stand wherever {lower(to)} may.
        </p>
        <Foot label="No longer a kind of it" run={() => editModel(`${from} is no longer a kind of ${lower(to)}`, (mm) => extendType(mm, join.from, null))}>
          {count(uses, 'entry')}
        </Foot>
      </>
    );
  }
  const name = join.relation;
  const r = g.mm.relations[name];
  if (!r || !r.allow.some((p) => p.from.includes(join.from) && p.to.includes(join.to))) return null;
  const label = g.relationLabel(r);
  const back = r.inverseLabel ?? (r.inverse ? human(r.inverse) : '');
  const set = (text: string, change: Partial<RelationType>) => editModel(`${from} ${lower(label)} ${lower(to)}: ${text}`, (mm) => changeRelation(mm, name, change));
  const props = r.props ?? [];
  const filed = r.kind === 'containment';
  const places = filed ? [] : placesFor(g.mm, r);
  const now = countOf(g.mm, name, join.from, join.to);
  const off = offCount(g, join);
  const own = filed || splitsOff(g.mm, name, join.from, join.to);
  const setHow = (c: Count, words: string) => {
    let by = name;
    void editModel(`${from} ${lower(label)} ${lower(to)}: ${words}`, (mm) => {
      const out = setCount(mm, name, join.from, join.to, c);
      by = out.name;
      return out.mm;
    }).then((ok) => ok && by !== name && moved({ ...join, key: `${by}|${join.from}|${join.to}`, relation: by }));
  };
  const others = r.allow.flatMap((p) => p.from.flatMap((a) => p.to.map((b) => [a, b] as const))).filter(([a, b]) => a !== join.from || b !== join.to);
  return (
    <>
      <div className="says two">
        <b>{from}</b>
        <Editable value={label} label="Its name" placeholder="Such as Contains" onSave={(t) => set(`called ${t}`, { label: t })} />
        <b>{to}</b>
        <span>{to}</span>
        <Editable value={back} label="Its name from the other end" placeholder="Such as Part of" onSave={(t) => set(t ? `${lower(t)}, read backwards` : 'not read backwards', { inverseLabel: t || undefined, ...(filed ? {} : { inverse: t ? (r.inverse ?? relationName(g.mm, t)) : undefined }) })} />
        <span>{from}</span>
      </div>
      <HowMany from={from} to={to} now={now} set={setHow} />
      {off.length > 0 && (
        <p>
          Not so yet in {some(off.map((p) => g.name(p)))}: the checks say so until it is put right.
        </p>
      )}
      {others.length > 0 && <p>Also said of {some(others.map(([a, b]) => `${lower(endName(g, a))} and ${lower(endName(g, b))}`))}. {own ? 'How many is said of these two only; what else is changed here is changed there too.' : 'What is changed here is changed there too.'}</p>}
      <details className="more">
        <summary>More</summary>
        <div className="sets-list">
        {filed ? (
          <p className="note">
            {livesInOwner(g.mm, join.to)
              ? `A ${lower(to)} lives only in the entry it belongs to: it is made there, kept in its folder and deleted with it.`
              : `A ${lower(to)} in its folder is its own and is deleted with it. One that stands elsewhere may be shared.`}
          </p>
        ) : (
          <>
            <Switch label="Made of it" hint="A part, which others may share" on={r.kind === 'composition'} set={(on) => set(on ? 'its parts' : 'a link', { kind: on ? 'composition' : undefined })} />
            {r.kind === 'composition' && (r.into || places.length > 0) && (
              <Line label="They stand in">
                <select aria-label="Where its parts stand" title="In an entry that has a place for them, as a layout has for a page" value={r.into ?? ''} onChange={(e) => void set(e.target.value ? 'where its parts stand' : 'its parts stand in the entry itself', { into: e.target.value || undefined })}>
                  <option value="">The entry itself</option>
                  {places.map((x) => (
                    <option key={x.name} value={x.name}>
                      Its {g.farEnd(x)}
                    </option>
                  ))}
                </select>
              </Line>
            )}
            <Switch label="Limits who sees it" hint="An audience, a market" on={!!r.condition} set={(on) => set(on ? 'limits who sees it' : 'does not limit who sees it', { condition: on })} />
            <Line label="Said on each link">
              <Value
                field={{ name: 'props', type: 'text', many: true }}
                label="what is said on each link"
                value={props.map((p) => g.fieldLabel(p))}
                save={(v) => {
                  const next = (v as string[] | undefined) ?? [];
                  return set('what is said on each link', { props: next.map((w) => props.find((p) => g.fieldLabel(p) === w) ?? { name: keyOf(w) || 'note', label: w, type: 'text' as const }) });
                }}
              />
            </Line>
          </>
        )}
        <Line label="What it is for">
          <Editable value={r.description ?? ''} label="What it is for" placeholder="Say it in a few words" onSave={(t) => set('described', { description: t })} />
        </Line>
        <Line label="In the files">
          <code>{name}</code>
        </Line>
        </div>
      </details>
      <Foot label="Delete" run={() => (ui.pop(null), editModel(`${from} no longer ${lower(label)} ${lower(to)}`, (mm) => forbidTarget(mm, name, join.from, join.to)))}>
        {uses ? `${count(uses, 'link')} in the content` : 'Not used in the content yet'}
      </Foot>
    </>
  );
}

// ---------- a type ----------

export function TypeSettings({ type }: { type: string }) {
  const g = useGraph();
  const ui = useUi();
  const { editModel: say } = useStudio();
  const t = g.mm.types[type];
  if (!t) return null;
  const id = typeNode(type);
  const name = g.label(type);
  const n = g.of(type).length;
  const holds = g.groups(id).some((x) => x.part && x.way === 'out');
  const row = arrangeOf(g.mm, type) === 'row';
  const pickBase = (e: React.MouseEvent<HTMLButtonElement>) =>
    ui.pop(
      anchorOf(e.currentTarget),
      <Picker
        title={`${name} is a kind of…`}
        placeholder="Find a type"
        items={(q) => [
          ...(t.extends ? [{ key: '-', label: 'Nothing: a type of its own', run: () => void say(`${name} is a type of its own`, (mm) => extendType(mm, type, null)) }] : []),
          ...g
            .types()
            .filter((x) => x !== type && x !== t.extends && !g.trail(typeNode(x)).includes(id) && matches(q, g.label(x)))
            .map((x) => ({ key: x, label: g.label(x), look: g.look(typeNode(x)), run: () => void say(`${name} is a kind of ${lower(g.label(x))}`, (mm) => extendType(mm, type, x)) })),
        ]}
      />,
    );
  const pickGroup = (e: React.MouseEvent<HTMLButtonElement>) =>
    ui.pop(
      anchorOf(e.currentTarget),
      <Picker
        title="Which group is it in?"
        placeholder="Find or name a group"
        items={(q) => [
          ...g
            .groupNames()
            .filter((x) => x !== t.group && matches(q, human(x)))
            .map((x) => ({ key: x, label: human(x), run: () => void say(`${name} is in ${human(x)}`, (mm) => changeType(mm, type, { group: x })) })),
          ...(t.group && !q ? [{ key: '-', label: 'No group', run: () => void say(`${name} is in no group`, (mm) => changeType(mm, type, { group: undefined })) }] : []),
          ...(q ? [{ key: 'new', label: `New group “${q}”`, isNew: true, run: () => void say(`${name} is in ${q}`, (mm) => changeType(mm, type, { group: slugOf(q) })) }] : []),
        ]}
      />,
    );
  return (
    <>
      <h4>{name}</h4>
      <div className="sets-list">
        <Says list={ui.findings.get(id) ?? []} />
        <Line label="What it is for">
          <Editable as="div" multiline value={t.description ?? ''} label="What it is for" placeholder="Say it in a few words" onSave={(v) => say(`Described ${name}`, (mm) => changeType(mm, type, { description: v }))} />
        </Line>
        <Line label="A kind of">
          <button type="button" className="in" onClick={pickBase}>
            {t.extends ? g.label(t.extends) : 'Nothing'}
          </button>
        </Line>
        <Line label="Group">
          <button type="button" className="in" onClick={pickGroup}>
            {t.group ? human(t.group) : 'No group'}
          </button>
        </Line>
        {holds && (
          <Line label="Its parts stand">
            <select aria-label="How the parts of an entry stand" value={row ? 'row' : 'column'} onChange={(e) => void say(`The parts of ${lower(name)} stand ${e.target.value === 'row' ? 'side by side' : 'under each other'}`, (mm) => setArrange(mm, type, e.target.value === 'row' ? 'row' : 'column'))}>
              <option value="column">Under each other</option>
              <option value="row">Side by side</option>
            </select>
          </Line>
        )}
        {(t.slot || !isSlot(g.mm, type)) && <Switch label="Place of a page" hint="In a layout, the parts of the page go here" on={!!t.slot} set={(on) => say(on ? `${name} is the place of a page in its layout` : `${name} is no longer the place of a page`, (mm) => changeType(mm, type, { slot: on }))} />}
        <Switch label="Only a base" hint="No entry is made of it, only of its kinds" on={!!t.abstract} set={(on) => say(on ? `${name} is only a base for others` : `Entries of ${name} can be made`, (mm) => changeType(mm, type, { abstract: on }))} />
        <Line label="Entries">
          {n ? (
            <button
              type="button"
              className="lk"
              onClick={() => {
                ui.pop(null);
                ui.open(libraryNode(type));
              }}
            >
              {count(n, 'entry')}
            </button>
          ) : (
            'None yet'
          )}
        </Line>
        <Line label="In the files">
          <code>{type}</code>
        </Line>
      </div>
    </>
  );
}
