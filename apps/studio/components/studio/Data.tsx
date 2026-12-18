'use client';
/** In the bottom panel: a view as an app receives it, with its variants and how it is sent; one entry or one type as it is kept. */
import { useMemo, useState, type ReactNode } from 'react';
import { resolveView, variantOptions, type FragmentStrategy, type VariantDefinition, type ViewDefinition } from '@foligraph/core';
import { saveView } from '@/lib/studio/edits';
import { refOf } from '@/lib/studio/graph';
import { useGraph, useStudio } from '@/lib/studio/session';
import { asSteps, fieldChoices, stepLabel, stepRelations, viewTitle } from '@/lib/studio/views';
import { viewOf } from '@/lib/studio/place';
import { count, keyOf, lower } from '@/lib/studio/words';
import { Choose } from './Choose';
import { Picker } from './Picker';
import { anchorOf, useUi } from './Ui';

const ITEMS = 3;
const LINES = 1500;

/** JSON with its parts told apart, long texts cut. */
function Json({ value }: { value: unknown }) {
  const text = useMemo(() => JSON.stringify(value, (_, v: unknown) => (typeof v === 'string' && v.length > 160 ? `${v.slice(0, 160)}…` : v), 2) ?? '', [value]);
  const lines = text.split('\n');
  const out: ReactNode[] = [];
  const re = /("(?:[^"\\]|\\.)*")(\s*:)?|\b(true|false|null|-?\d+(?:\.\d+)?)\b/g;
  const cut = lines.slice(0, LINES).join('\n');
  let last = 0;
  for (const m of cut.matchAll(re)) {
    out.push(cut.slice(last, m.index));
    out.push(
      <span key={m.index} className={m[2] ? 'k' : m[1] ? 's' : 'v'}>
        {m[1] ?? m[3]}
      </span>,
    );
    out.push(m[2] ?? '');
    last = m.index + m[0].length;
  }
  out.push(cut.slice(last));
  return (
    <pre className="json" tabIndex={0}>
      {out}
      {lines.length > LINES && `\n… ${lines.length - LINES} more lines`}
    </pre>
  );
}

/** What is chosen, as data. */
export function Data() {
  const { g, views } = useStudio();
  const { chosen, change } = useUi();
  if (change) return <p className="pad note">This is how things are kept now. In a change, the details say what was and what is.</p>;
  if (!g || !chosen) return <p className="pad note">Choose an entry, a type or a view to see it as data.</p>;
  const view = viewOf(chosen);
  if (view) return views[view] ? <ViewData key={view} view={views[view]!} /> : null;
  const ref = refOf(chosen);
  if (ref.kind === 'type') return <Json value={{ ...g.mm.types[ref.name], links: Object.fromEntries(g.links(ref.name).map((r) => [r.name, r])) }} />;
  const e = ref.kind === 'entry' ? g.entry(ref.path) : undefined;
  if (!e) return <p className="pad note">{g.look(chosen).name} is a list, not something that is kept. Choose one in it.</p>;
  const base = g.base(e.path);
  const { type, fields, relations, body, basedOn, abstract, overrides, locked } = g.laid.get(e.path) ?? e;
  return (
    <>
      {base && <p className="data-note">{e.echo ? `It has no file of its own until something is changed here. All of it comes from ${base}.` : `Only what is its own is kept. The rest comes from ${g.name(base)}.`}</p>}
      <Json value={{ path: e.path, type, basedOn, abstract, fields, relations, overrides, locked, children: e.children, body }} />
    </>
  );
}

function ViewData({ view: stored }: { view: ViewDefinition }) {
  const g = useGraph();
  const ui = useUi();
  const { edit, walks } = useStudio();
  const [chosen, setVariant] = useState<string | null>(null);
  const view = useMemo(() => asSteps(stored, g), [stored, g]);
  const names = Object.keys(view.variants ?? {}).filter((n) => n !== 'full');
  const variant = chosen && names.includes(chosen) ? chosen : 'full';
  const v: VariantDefinition = view.variants?.[variant] ?? {};
  const sent = useMemo(() => {
    try {
      // As it is published: a view in the older format by its own rules.
      const doc = resolveView(stored, g.entries, g.mm, variantOptions(stored, stored.variants?.[variant] ? variant : 'full')).document;
      const size = new Blob([JSON.stringify(doc)]).size;
      return { doc, size };
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [stored, g, variant]);
  const start = walks[view.name]?.start.kept ?? [];
  const all = fieldChoices(g, start);
  const steps = stepRelations(view);
  const save = (text: string, next: ViewDefinition) => edit(`${viewTitle(view)}: ${text}`, (d) => saveView(d, next));
  const setVariantTo = (text: string, next: VariantDefinition) => save(`${variant} ${text}`, { ...view, variants: { ...view.variants, [variant]: next } });
  const fields = v.fields ?? (variant === 'full' ? view.fields : undefined);
  const { doc } = sent;

  return (
    <>
      <div className="kinds">
        <button type="button" className="chip" aria-pressed={variant === 'full'} onClick={() => setVariant(null)}>
          All of it
        </button>
        {names.map((n) => (
          <button key={n} type="button" className="chip" aria-pressed={variant === n} onClick={() => setVariant(n)}>
            {n}
          </button>
        ))}
        <button
          type="button"
          className="chip"
          onClick={(e) =>
            ui.pop(
              anchorOf(e.currentTarget),
              <Picker
                title="A smaller version of this view"
                placeholder="Name it, such as list"
                note="The same entries with fewer fields or fewer steps, for a place that needs less."
                items={(q) => {
                  const name = keyOf(q);
                  return name && name !== 'full' && !names.includes(name) ? [{ key: 'new', label: `New version “${name}”`, isNew: true, run: () => void save(`new version ${name}`, { ...view, variants: { ...view.variants, [name]: {} } }).then((ok) => ok && setVariant(name)) }] : [];
                }}
              />,
            )
          }
        >
          + smaller version
        </button>
        <span className="sp" />
        {start.length > 0 && (
          <button
            type="button"
            className="chip"
            onClick={(e) =>
              ui.pop(
                anchorOf(e.currentTarget),
                <Choose
                  title="Fields that are sent"
                  all={all}
                  chosen={fields ?? null}
                  none="Every field"
                  onDone={(next) =>
                    variant === 'full'
                      ? void save(next ? `${next.length} fields` : 'every field', next ? { ...view, fields: next } : (({ fields: _f, ...rest }) => rest)(view) as ViewDefinition)
                      : void setVariantTo(next ? `with ${next.length} fields` : 'with every field', next ? { ...v, fields: next } : (({ fields: _f, ...rest }) => rest)(v))
                  }
                />,
              )
            }
          >
            {fields ? count(fields.length, 'field') : variant === 'full' ? 'Every field' : 'The same fields'}
          </button>
        )}
        {variant !== 'full' && steps.length > 0 && (
          <button
            type="button"
            className="chip"
            onClick={(e) =>
              ui.pop(
                anchorOf(e.currentTarget),
                <Choose
                  title="Steps that are followed"
                  all={steps.map((s) => ({ name: s, label: stepLabel(g, { relation: s }) }))}
                  chosen={v.relations ?? null}
                  none="Every step"
                  onDone={(next) => void setVariantTo(next ? `follows ${next.length} of its steps` : 'follows every step', next ? { ...v, relations: next } : (({ relations: _r, ...rest }) => rest)(v))}
                />,
              )
            }
          >
            {v.relations ? `${v.relations.length} of ${steps.length} steps` : 'Every step'}
          </button>
        )}
        {variant === 'full' ? (
          <Split view={view} save={save} />
        ) : (
          <button type="button" className="chip" onClick={() => void save(`without version ${variant}`, { ...view, variants: Object.fromEntries(Object.entries(view.variants ?? {}).filter(([n]) => n !== variant)) })}>
            Delete this version
          </button>
        )}
      </div>
      <p className="data-note">
        {sent.error ? (
          <span className="bad-text">{sent.error}</span>
        ) : (
          <>
            What your app receives{Array.isArray(doc) && doc.length > ITEMS ? `: the first ${ITEMS} of ${doc.length}` : ''}. {Math.max(1, Math.round(sent.size! / 1024))} kB in all, at <code>{view.name}</code>.
          </>
        )}
      </p>
      {!sent.error && <Json value={Array.isArray(doc) ? doc.slice(0, ITEMS) : doc} />}
    </>
  );
}

const WAYS: { by: 'subtree' | 'depth'; label: string; sub: string }[] = [
  { by: 'subtree', label: 'Also one by one', sub: 'each item or child alone' },
  { by: 'depth', label: 'Also level by level', sub: 'what is nearest first' },
];

/** How the document is also cut into pieces, for an app that loads it bit by bit. */
function Split({ view, save }: { view: ViewDefinition; save: (text: string, next: ViewDefinition) => Promise<boolean> }) {
  const ui = useUi();
  const now = view.fragments ?? [];
  const names = now.map((f) => WAYS.find((w) => w.by === f.by)?.label ?? 'Also by groups of fields');
  const set = (fragments: FragmentStrategy[], text: string) => void save(text, fragments.length ? { ...view, fragments } : (({ fragments: _f, ...rest }) => rest)(view) as ViewDefinition);
  return (
    <button
      type="button"
      className="chip"
      onClick={(e) =>
        ui.pop(
          anchorOf(e.currentTarget),
          <Picker
            title="How it is sent"
            placeholder="In one piece, one by one…"
            items={(q) => [
              ...WAYS.map((w) => {
                const on = now.some((f) => f.by === w.by);
                return { key: w.by, label: on ? `Not ${lower(w.label.slice(5))}` : w.label, sub: w.sub, run: () => set(on ? now.filter((f) => f.by !== w.by) : [...now, { by: w.by }], on ? `no longer sent ${lower(w.label.slice(5))}` : `sent ${lower(w.label)}`) };
              }),
              ...(now.length ? [{ key: 'one', label: 'In one piece only', run: () => set([], 'sent in one piece') }] : []),
            ].filter((c) => c.label.toLowerCase().includes(q.toLowerCase()))}
          />,
        )
      }
    >
      {names.length ? names.join(', ') : 'In one piece'}
    </button>
  );
}
