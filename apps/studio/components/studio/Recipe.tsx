'use client';
/**
 * A view as a recipe that can be read aloud: what it starts with, the rules
 * of each step and what is followed next, each with how many entries are
 * kept. It is the first section of the view's details; the document beside it
 * shows the result at once.
 */
import { Fragment, useState } from 'react';
import { type Rule, type StepWalk, type ViewDefinition, type ViewStep, type ViewWalk } from '@foligraph/core';
import { saveView } from '@/lib/studio/edits';
import { typeNode } from '@/lib/studio/graph';
import { useGraph, useStudio } from '@/lib/studio/session';
import { addRule, addStep, asSteps, fieldChoices, kindOf, partAt, removeRule, removeStep, ruleChoices, ruleValues, ruleWords, setFields, stepChoices, stepLabel, stepWalk, turnRule, viewTitle, type RuleChoice, type StepAt } from '@/lib/studio/views';
import { count, lower } from '@/lib/studio/words';
import { Choose } from './Choose';
import { IconButton } from '../Frame';
import { Sign, Tile } from './Glyph';
import { matches, Picker, type Choice } from './Picker';
import { anchorOf, useUi, type Anchor } from './Ui';

const same = (a: StepAt | null, b: StepAt) => a !== null && a.length === b.length && a.every((x, i) => x === b[i]);

/** In short how much it filters. */
export function rulesIn(view: ViewDefinition): string {
  const all = (p: { where?: Rule[]; follow?: ViewStep[] }): number => (p.where?.length ?? 0) + (p.follow ?? []).reduce((n, x) => n + all(x), 0);
  const n = all(view as { where?: Rule[]; follow?: ViewStep[] });
  return n ? count(n, 'rule') : 'No rules';
}

export function Recipe({ view, walk }: { view: ViewDefinition; walk: ViewWalk }) {
  const g = useGraph();
  const ui = useUi();
  const { step, setStep, frame } = ui;
  const { edit, links } = useStudio();
  /** Steps that reach nothing are counted, and drawn when asked for. */
  const [unmet, setUnmet] = useState(false);
  const title = viewTitle(view);
  const save = (text: string, next: ViewDefinition) => edit(`${title}: ${text}`, (d) => saveView(d, next));
  /** One step's entries alone, in a lens that lists them. */
  const only = (at: StepAt) => setStep(same(step, at) ? null : at);

  const addRuleAt = (anchor: Anchor, at: StepAt) => {
    const ids = stepWalk(walk, at).reached;
    const put = (rule: Rule) => {
      const w = ruleWords(g, rule, ids);
      void save(`only where ${lower(w.what)} ${w.how} ${w.value}`, addRule(view, at, rule));
    };
    const pickValue = (c: RuleChoice) => {
      const values = ruleValues(g, links!, ids, c.on);
      const items = (q: string): Choice[] => [
        ...values.filter((v) => matches(q, v.label)).map((v): Choice => ({ key: JSON.stringify(v.rule), label: v.label, sub: `keeps ${v.keeps}`, look: v.entry ? g.look(v.entry) : undefined, run: () => put(v.rule) })),
        ...(q && c.on.field ? [{ key: 'has', label: `Contains “${q}”`, isNew: true, run: () => put({ ...c.on, contains: q }) }] : []),
        ...(!q && c.on.type === undefined ? [{ key: 'any', label: 'Anything, as long as it is filled in', sub: `keeps ${c.has}`, run: () => put({ ...c.on }) }] : []),
      ];
      ui.pop(anchor, <Picker key="value" title={`${c.label} is…`} placeholder="Pick a value or type part of it" items={items} />);
    };
    const choices = ruleChoices(g, links!, ids);
    const kinds = (c: RuleChoice) => (c.on.relation ? g.mm.relations[c.on.relation] ? c.sub : `${c.sub}, linked from` : c.sub);
    ui.pop(anchor, <Picker key="what" title="Keep only those where…" placeholder={`${choices.slice(0, 2).map((c) => c.label).join(', ') || 'Title'}…`} items={(q) => choices.filter((c) => matches(q, c.label, c.sub)).map((c) => ({ key: JSON.stringify(c.on), label: c.label, sub: kinds(c), run: () => pickValue(c) }))} />);
  };

  const addStepAt = (anchor: Anchor, at: StepAt) => {
    const choices = stepChoices(g, links!, stepWalk(walk, at).kept, partAt(view, at).follow ?? []);
    const items = (q: string): Choice[] =>
      choices
        .filter((c) => matches(q, c.label, ...c.like))
        .map((c) => ({ key: JSON.stringify(c.step), label: c.label, sub: `${c.reaches}${c.like[0] ? ` · ${c.like[0].length > 20 ? `${c.like[0].slice(0, 19)}…` : c.like[0]}` : ''}`, run: () => void save(`follows “${lower(c.label)}”`, addStep(view, at, c.step)) }));
    ui.pop(anchor, <Picker title="Follow from here to…" placeholder="Find a link" items={items} note={choices.length ? undefined : 'Nothing more hangs off these entries.'} />);
  };

  const leg = (at: StepAt, w: StepWalk, followed?: ViewStep): React.ReactNode => {
    const part = partAt(view, at);
    const first = !at.length;
    const root = view.root;
    const kind = first && 'type' in root ? { label: kindOf(g, g.of(root.type)).label, type: root.type } : kindOf(g, w.kept.length ? w.kept : w.reached);
    const entry = first && 'entry' in root ? root.entry : null;
    const look = entry && g.entries.has(entry) ? g.look(entry) : kind.type ? g.look(typeNode(kind.type)) : null;
    const what = entry ? (look?.name ?? entry) : first && 'type' in root ? g.look(`all:${root.type}`).name : kind.label;
    const name = followed ? stepLabel(g, followed) : what;
    const steps = part.follow ?? [];
    const reach = (i: number) => w.follow[i]?.reached.length ?? 0;
    const none = steps.filter((_, i) => !reach(i));
    return (
      <div className={`leg${same(step, at) ? ' on' : ''}`}>
        <div className="legh">
          {first ? look && <Tile look={look} /> : <Sign name="chev" />}
          <button type="button" aria-pressed={same(step, at)} title={`Show only these: ${lower(what)}`} onClick={() => only(at)}>
            {name}
          </button>
          <small>{w.kept.length !== w.reached.length ? `${w.kept.length} of ${w.reached.length}` : w.kept.length}</small>
          {followed && <IconButton name="x" label={`Stop following ${name}`} onClick={() => (setStep(null), void save(`no longer follows ${lower(name)}`, removeStep(view, at)))} />}
        </div>
        <div className="more">
          {(part.where ?? []).map((r, i) => {
            const words = ruleWords(g, r, w.reached);
            return (
              <span key={i} className="chip rule">
                {words.what}{' '}
                <button type="button" className="lk" title="Turn it round" onClick={() => void save(`${lower(words.what)} ${r.not ? words.how.replace(' not', '').replace('does contain', 'contains') : `not ${words.value}`}`, turnRule(view, at, i))}>
                  {words.how}
                </button>{' '}
                {words.value}
                <button type="button" aria-label={`Remove the rule: ${words.what} ${words.how} ${words.value}`} title="Remove the rule" onClick={() => void save(`no rule on ${lower(words.what)}`, removeRule(view, at, i))}>
                  <Sign name="x" />
                </button>
              </span>
            );
          })}
          <button type="button" className="chip" onClick={(e) => addRuleAt(anchorOf(e.currentTarget), at)}>
            <Sign name="plus" />
            Rule
          </button>
          <button type="button" className="chip" onClick={(e) => addStepAt(anchorOf(e.currentTarget), at)}>
            <Sign name="plus" />
            Follow
          </button>
          {(part.fields || (frame.bottom && frame.tab === 'data')) && (
            <button
              type="button"
              className="chip"
              title="What is sent of each"
              onClick={(e) =>
                ui.pop(
                  anchorOf(e.currentTarget),
                  <Choose title={`Fields of ${lower(what)} that are sent`} all={fieldChoices(g, w.kept)} chosen={part.fields ?? null} none="Every field" onDone={(next) => void save(next ? `${next.length} fields of ${lower(what)}` : `every field of ${lower(what)}`, setFields(view, at, next ?? undefined))} />,
                )
              }
            >
              {part.fields ? count(part.fields.length, 'field') : 'Every field'}
            </button>
          )}
        </div>
        {steps.map((s, i) => (reach(i) || unmet ? <Fragment key={`${s.relation}:${i}`}>{leg([...at, i], w.follow[i] ?? { reached: [], kept: [], follow: [] }, s)}</Fragment> : null))}
        {none.length > 0 && (
          <button type="button" className="lk out" aria-expanded={unmet} onClick={() => setUnmet(!unmet)} title={none.map((s) => stepLabel(g, s)).join(', ')}>
            {unmet ? 'Hide the steps that find nothing' : `${count(none.length, 'more step')} with nothing there yet`}
          </button>
        )}
      </div>
    );
  };

  return (
    <div className="recipe">
      {leg([], walk.start)}
      {step && (
        <button type="button" className="lk out" onClick={() => setStep(null)}>
          Show all steps
        </button>
      )}
    </div>
  );
}
