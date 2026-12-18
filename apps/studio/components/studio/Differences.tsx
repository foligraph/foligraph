'use client';
/**
 * The details of a change: what was and what is, field by field, word by
 * word, link by link. Nothing is edited here; what can still be edited is
 * opened where that is done.
 */
import { useMemo, type ReactNode } from 'react';
import type { Field, FieldValue } from '@foligraph/core';
import type { OpenChange } from '@/lib/studio/change';
import { differences, inWords, isOf, onlyInside, SIGNS, tally, viewDifferences, type Comparison, type FieldChange, type Listed, type LinksChange, type Sign } from '@/lib/studio/compare';
import { shortDate } from '@/lib/studio/content';
import { refOf } from '@/lib/studio/graph';
import { kidsOf, viewOf } from '@/lib/studio/place';
import { words } from '@/lib/studio/sequence';
import { viewTitle } from '@/lib/studio/views';
import { human, lower } from '@/lib/studio/words';
import { AssetImage, pictureType } from '../AssetImage';
import { changeTitle } from '../Frame';
import { Accordion, type Part } from './Accordion';
import { kindLabel } from './actions';
import { Sign as Icon, Tile } from './Glyph';
import { Mark, signLabel } from './Marks';
import { linksSection, useUi } from './Ui';
import { coloursOf, localTime } from './Value';

/** A list up to this long is shown whole, so that the place of what changed can be seen; of a longer one, only that. */
const WHOLE = 12;
const MANY = 60;

export function Differences({ change, id }: { change: OpenChange; id: string | null }) {
  const { c } = change;
  if (!c) return <p className="pad note">{change.error ? 'There is nothing to show of this change.' : 'Reading both versions…'}</p>;
  if (!id) return <Summary c={c} name={change.name} />;
  const view = viewOf(id);
  if (view !== null) return <ViewChanged c={c} name={view} current={change.current} />;
  const { kind } = refOf(id);
  return kind === 'entry' || kind === 'type' ? <NodeChanged c={c} id={id} current={change.current} /> : <ShelfChanged c={c} id={id} />;
}

function Who({ tile, name, sign, children }: { tile: ReactNode; name: string; sign?: Sign | null; children?: ReactNode }) {
  return (
    <div className="who">
      {tile}
      <div>
        <h2>{name}</h2>
        <p className="note">
          {sign && (
            <span className={`became ${sign}`}>
              <Mark sign={sign} />
              {signLabel(sign)}
            </span>
          )}
          {children}
        </p>
      </div>
    </div>
  );
}

const PLAIN = { hue: 214, glyph: null, letters: '', picture: null };

function Summary({ c, name }: { c: Comparison; name: string }) {
  const lines = [
    { name: 'Content', n: tally(c, isOf('content')) },
    { name: 'Model', n: tally(c, isOf('model')) },
    { name: 'Views', n: tally(c, (id) => viewOf(id) !== null) },
  ].filter((l) => SIGNS.some((s) => l.n[s]));
  return (
    <div className="acc-top">
      <Who tile={<Tile look={PLAIN} sign="changes" big />} name={changeTitle(name)}>
        {lines.length ? 'What differs from the published version' : 'Nothing differs from the published version'}
      </Who>
      {lines.length > 0 && (
        <div className="pad">
          <dl className="sums">
            {lines.map((l) => (
              <div key={l.name}>
                <dt>{l.name}</dt>
                <dd>{inWords(l.n)}</dd>
              </div>
            ))}
          </dl>
          <p className="note">Choose anything that is marked to see what it was and what it is now.</p>
        </div>
      )}
    </div>
  );
}

// ---------- a value ----------

const isEmpty = (v: FieldValue | undefined) => v === undefined || v === null || v === '';
function said(f: Field, v: FieldValue | undefined, model: boolean): string {
  if (isEmpty(v)) return '';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (model && f.name === 'type') return kindLabel(String(v));
  if (f.type === 'select') return human(String(v));
  if (f.type === 'date') return shortDate(String(v));
  if (f.type === 'datetime') return localTime(String(v)).replace('T', ', ') || String(v);
  return typeof v === 'object' ? JSON.stringify(v, null, 1) : String(v);
}

/** One text with the words that went and those that came; two that have nothing in common, one after the other. */
function Words({ was, is }: { was: string; is: string }) {
  const parts = useMemo(() => words(was, is), [was, is]);
  if (!was || !is || !parts.some((p) => p.side === 'same' && /[\p{L}\p{N}]/u.test(p.text))) {
    return (
      <span className="was-is">
        {was && <del>{was}</del>}
        {is && <ins>{is}</ins>}
      </span>
    );
  }
  return <span className="words-of">{parts.map((p, i) => (p.side === 'same' ? <span key={i}>{p.text}</span> : p.side === 'was' ? <del key={i}>{p.text}</del> : <ins key={i}>{p.text}</ins>))}</span>;
}

const Picture = ({ name, says }: { name: string; says?: 'was' | 'is' }) => (
  <figure className={says}>
    <AssetImage name={name}>
      <span className="none">{pictureType(name) ? 'Picture' : 'File'}</span>
    </AssetImage>
    {says && <figcaption>{says === 'was' ? 'Was' : 'Is'}</figcaption>}
  </figure>
);

const listOf = (v: FieldValue | undefined): FieldValue[] => (Array.isArray(v) ? (v as FieldValue[]) : isEmpty(v) ? [] : [v as FieldValue]);

/** `alone`: there is only one version, so nothing in it differs. */
export function Values({ f, was, is, model, alone }: { f: Field; was: FieldValue | undefined; is: FieldValue | undefined; model: boolean; alone: boolean }) {
  if (f.type === 'asset') {
    const [a, b] = [listOf(was).map(String), listOf(is).map(String)];
    return (
      <span className="pics">
        {alone
          ? [...a, ...b].map((x) => <Picture key={x} name={x} />)
          : [...a.filter((x) => !b.includes(x)).map((x) => <Picture key={x} name={x} says="was" />), ...b.filter((x) => !a.includes(x)).map((x) => <Picture key={x} name={x} says="is" />)]}
      </span>
    );
  }
  const colours = [coloursOf(was), coloursOf(is)] as const;
  if (colours[0].length || colours[1].length) {
    const [a, b] = colours.map((x) => new Map(x));
    const keys = [...new Set([...a!.keys(), ...b!.keys()])].filter((k) => a!.get(k) !== b!.get(k));
    const dot = (colour: string | undefined) => colour && <i title={colour} style={{ background: colour }} />;
    return (
      <span className="hues">
        {keys.map((k) => (
          <span key={k}>
            <small>{human(k)}</small>
            {dot(a!.get(k))}
            {!alone && a!.get(k) && b!.get(k) && <Icon name="chev" label="now" />}
            {dot(b!.get(k))}
          </span>
        ))}
        {!keys.length && <Words was={said(f, was, model)} is={said(f, is, model)} />}
      </span>
    );
  }
  if (alone) return <span className="one">{listOf(is ?? was).map((x) => said(f, x, model)).join(', ')}</span>;
  if ((Array.isArray(was) || Array.isArray(is)) && [...listOf(was), ...listOf(is)].every((x) => typeof x !== 'object')) {
    const [a, b] = [listOf(was).map((x) => said(f, x, model)), listOf(is).map((x) => said(f, x, model))];
    const kept = a.filter((x) => b.includes(x));
    return (
      <span className="was-is in-line">
        {a.filter((x) => !b.includes(x)).map((x) => <del key={x}>{x}</del>)}
        {b.filter((x) => !a.includes(x)).map((x) => <ins key={x}>{x}</ins>)}
        {kept.length > 0 && <span>{a.length === b.length && kept.length === a.length ? `In another order: ${b.join(', ')}` : kept.join(', ')}</span>}
      </span>
    );
  }
  // Words are told apart in a text; a number, a date or a choice went as a whole.
  if (f.type !== 'text' && f.type !== 'markdown' && f.type !== 'json') {
    return (
      <span className="was-is in-line">
        {!isEmpty(was) && <del>{said(f, was, model)}</del>}
        {!isEmpty(is) && <ins>{said(f, is, model)}</ins>}
      </span>
    );
  }
  return <Words was={said(f, was, model)} is={said(f, is, model)} />;
}

const Lines = ({ list, model, alone }: { list: FieldChange[]; model: boolean; alone: boolean }) => (
  <div className="fl told">
    {list.map((x) => (
      <div key={x.field.name} className="f1">
        <span className="l">{x.label}</span>
        <div className="v">
          <Values f={x.field} was={x.was} is={x.is} model={model} alone={alone} />
        </div>
      </div>
    ))}
  </div>
);

// ---------- an entry, a type ----------

function NodeChanged({ c, id, current }: { c: Comparison; id: string; current: boolean }) {
  const ui = useUi();
  const d = useMemo(() => differences(c, id), [c, id]);
  const model = refOf(id).kind === 'type';
  const look = c.g.look(id);
  const alone = d.sign === 'added' || d.sign === 'removed';
  const parts: Part[] = [];
  const picture = d.fields.find((f) => f.field.type === 'asset' && !f.field.many);
  if (d.place) {
    parts.push({ key: 'Place', name: 'Place', sum: 'Moved', body: <div className="pad"><div className="fl told"><div className="f1"><span className="l">Kept in</span><div className="v mono"><Words was={d.place.was} is={d.place.is} /></div></div></div></div> });
  }
  if (d.fields.length) parts.push({ key: model ? 'About' : 'Fields', name: model ? 'About the type' : 'Fields', sum: d.fields.length === 1 ? d.fields[0]!.label : d.fields.length, body: <div className="pad"><Lines list={picture ? [picture, ...d.fields.filter((f) => f !== picture)] : d.fields} model={model} alone={alone} /></div> });
  if (d.own.length) {
    parts.push({
      key: 'Fields',
      name: 'Fields',
      sum: alone ? d.own.length : inWords(countOf(d.own)),
      body: (
        <ul className="told-list">
          {d.own.map((f) => (
            <li key={f.name} className={!alone && f.sign ? `is-${f.sign}` : undefined}>
              <div className="lh">
                {!alone && f.sign && <Mark sign={f.sign} />}
                <b>{f.label}</b>
                {f.moved && <small>stands elsewhere</small>}
              </div>
              {f.about.length > 0 && <Lines list={f.about} model alone={f.sign !== 'changed'} />}
            </li>
          ))}
        </ul>
      ),
    });
  }
  if (d.text) parts.push({ key: 'Text', name: 'Text', sum: !d.text.was ? 'New' : !d.text.is ? 'Taken out' : 'Changed', body: <div className="pad long">{alone ? <span className="one">{d.text.is || d.text.was}</span> : <Words was={d.text.was} is={d.text.is} />}</div> });
  for (const l of d.links) parts.push(linksPart(c, l, alone, model));
  const there = d.sign !== 'removed';
  return (
    <>
      <div className="acc-top">
        <Who tile={<Tile look={look} plain big />} name={look.name} sign={d.sign}>
          {look.sub}
        </Who>
        {parts.length ? (
          <Accordion parts={parts} />
        ) : (
          <p className="pad note">{!d.sign ? 'It is as it was. It is shown for what is tied to it.' : alone ? 'There is nothing in it.' : 'It stands elsewhere among the others; the rest is as it was.'}</p>
        )}
      </div>
      {current && there && (
        <div className="foot">
          <button type="button" className="chip" onClick={() => ui.open(id)}>
            <Icon name="write" />
            Open to edit
          </button>
        </div>
      )}
    </>
  );
}

const countOf = (list: { sign: Sign | null }[]) => {
  const n: Record<Sign, number> = { added: 0, changed: 0, removed: 0 };
  for (const x of list) if (x.sign) n[x.sign]++;
  return n;
};

const linksPart = (c: Comparison, l: LinksChange, alone: boolean, model: boolean): Part => ({
  key: linksSection(l.key),
  name: l.label,
  sum: alone ? l.list.length : inWords(countOf(l.list)) || 'changed',
  body: (
    <>
      {l.about.length > 0 && <div className="pad"><Lines list={l.about} model alone={false} /></div>}
      <List c={c} list={l.list} alone={alone} model={model} />
    </>
  ),
});

/** What is linked to, in order, with what came, went and stands elsewhere now. */
function List({ c, list, alone, model }: { c: Comparison; list: Listed[]; alone: boolean; model: boolean }) {
  const ui = useUi();
  const short = list.length <= WHOLE;
  const shown = (alone || short ? list : list.filter((x) => x.sign)).slice(0, MANY);
  const rest = list.length - shown.length;
  return (
    <ul className="links told-links">
      {shown.map((x) => {
        const anything = x.id === '*';
        const look = anything ? { ...PLAIN, name: 'Anything', sub: '' } : c.g.look(x.id);
        const sign = alone ? null : x.sign;
        const body = (
          <>
            {!alone && (sign ? <Mark sign={sign} /> : <span className="mk none" />)}
            <Tile look={look} />
            <span className="tx">{look.name}</span>
            {sign && x.moved && x.was !== null && x.is !== null && (
              <small title="Its place among the others">
                {x.was} → {x.is}
              </small>
            )}
          </>
        );
        const cls = `row${sign ? ` is-${sign}` : alone ? '' : ' calm'}`;
        return (
          <li key={x.id}>
            {anything || !c.g.has(x.id) ? (
              <span className={cls}>{body}</span>
            ) : (
              <button type="button" className={cls} title={[look.name, look.sub].filter(Boolean).join('\n')} onClick={() => ui.mark(x.id)}>
                {body}
              </button>
            )}
            {x.props.length > 0 && <div className="pad"><Lines list={x.props} model={model} alone={false} /></div>}
          </li>
        );
      })}
      {rest > 0 && <li className="pad note">{alone || shown.length === MANY ? `${rest} more` : rest === 1 ? 'One other is as it was' : `${rest} others are as they were`}</li>}
    </ul>
  );
}

// ---------- a view ----------

function ViewChanged({ c, name, current }: { c: Comparison; name: string; current: boolean }) {
  const ui = useUi();
  const d = useMemo(() => viewDifferences(c, name), [c, name]);
  const view = c.views.is[name] ?? c.views.was[name];
  if (!view) return null;
  const alone = d.sign === 'added' || d.sign === 'removed';
  const entries = (key: string, label: string, ids: string[], sign: Sign): Part[] =>
    ids.length ? [{ key, name: label, sum: ids.length, body: <List c={c} list={ids.map((id, i) => ({ id, sign, was: null, is: i + 1, moved: false, props: [] }))} alone={alone} model={false} /> }] : [];
  const parts: Part[] = [
    ...(d.about.length ? [{ key: 'About', name: 'About the view', body: <div className="pad"><Lines list={d.about} model={false} alone={alone} /></div> }] : []),
    {
      key: 'Filter',
      name: 'Filter',
      sum: onlyInside(d) ? 'Kept otherwise' : d.lines.some((l) => l.side !== 'same') ? (alone ? '' : 'Changed') : 'As it was',
      body: (
        <div className="pad">
          <ul className="recipe-was">
            {d.lines.map((l, i) => (
              <li key={i} className={l.side === 'same' || alone ? undefined : l.side} style={{ paddingLeft: 8 + (l.text.length - l.text.trimStart().length) * 7 }}>
                {l.side === 'same' || alone ? l.text : l.side === 'was' ? <del>{l.text.trim()}</del> : <ins>{l.text.trim()}</ins>}
              </li>
            ))}
          </ul>
          {onlyInside(d) && <p className="note">Something in it is written otherwise, such as how it is sent. Its rules and steps are as they were.</p>}
        </div>
      ),
    },
    ...entries('Gains', alone ? 'What it shows' : 'Shown now', d.gains, 'added'),
    ...entries('Loses', alone ? 'What it showed' : 'No longer shown', d.loses, 'removed'),
  ];
  return (
    <>
      <div className="acc-top">
        <Who tile={<Tile look={PLAIN} sign="views" big />} name={viewTitle(view)} sign={d.sign}>
          View
        </Who>
        <Accordion parts={parts} />
      </div>
      {current && d.sign !== 'removed' && (
        <div className="foot">
          <button type="button" className="chip" onClick={() => ui.show({ view: name, on: null })}>
            <Icon name="write" />
            Open to edit
          </button>
        </div>
      )}
    </>
  );
}

// ---------- the shelf of a kind, a group of types ----------

function ShelfChanged({ c, id }: { c: Comparison; id: string }) {
  const ref = refOf(id);
  const look = c.g.look(id);
  const ids = (ref.kind === 'library' ? c.g.of(ref.name) : kidsOf(c.g, id)).filter((x) => c.signs.has(x));
  return (
    <div className="acc-top">
      <Who tile={<Tile look={look} big />} name={look.name}>
        {ids.length ? inWords(countOf(ids.map((x) => ({ sign: c.signs.get(x)! })))) : `Nothing in ${lower(look.name)} changed`}
      </Who>
      {ids.length > 0 && <List c={c} list={ids.map((x, i) => ({ id: x, sign: c.signs.get(x)!, was: null, is: i + 1, moved: false, props: [] }))} alone={false} model={ref.kind !== 'library'} />}
    </div>
  );
}
