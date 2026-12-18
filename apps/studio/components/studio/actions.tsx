'use client';
/**
 * The gestures of the workspace, the same in every lens: add, take out,
 * move, limit who sees it, make a view, find. Each ends in an edit that is
 * written at once and can be undone.
 */
import { useMemo } from 'react';
import { canContain, hasRoom, livesInOwner, ownerOf, ownsType, type FieldType, type Rule } from '@foligraph/core';
import { createEntry, deleteAll, deleteEntries, giveTo, link, placeChild, placeLink, removeView, saveView, setField, setPrototype, share, sharers, takeOut, unlink, type Draft } from '@/lib/studio/edits';
import { addType, isShared } from '@/lib/studio/create';
import { START } from '@/lib/studio/address';
import { fold } from '@/lib/studio/frame';
import { addsTo, attachable, chosenType, levelOf, newTypes, viewNode } from '@/lib/studio/place';
import { refOf, typeNode, type NodeGroup, type StudioGraph } from '@/lib/studio/graph';
import { addField, removeType } from '@/lib/studio/model';
import { useStudio } from '@/lib/studio/session';
import { asSteps, viewName, viewTitle } from '@/lib/studio/views';
import { human, lower, plural, some } from '@/lib/studio/words';
import { useNotices } from '@/lib/notices';
import { AddType } from './AddType';
import { Deleting } from './Deleting';
import { matches, Picker, type Choice } from './Picker';
import { useUi, type Anchor } from './Ui';

const KINDS: { type: FieldType; label: string }[] = [
  { type: 'text', label: 'Short text' },
  { type: 'markdown', label: 'Long text' },
  { type: 'number', label: 'Number' },
  { type: 'boolean', label: 'Yes or no' },
  { type: 'select', label: 'One of a list' },
  { type: 'date', label: 'Date' },
  { type: 'datetime', label: 'Date and time' },
  { type: 'asset', label: 'Picture or file' },
  { type: 'json', label: 'Data (JSON)' },
];
export const kindLabel = (t: string): string => KINDS.find((k) => k.type === t)?.label ?? t;
export const FIELD_KINDS = KINDS;

/** Where nothing holds what is made. */
const START_GROUP: NodeGroup = { key: 'start', way: 'start', relation: null, label: 'New', ids: [], part: true, many: true, required: false, can: [] };

/** Said at the + of an entry that others are based on. */
const alsoIn = (g: StudioGraph, path: string | null): string | undefined => {
  const on = path && g.entries.has(path) ? g.basedOn(path, true) : [];
  return on.length ? `It shows at once in ${some(on.map((p) => g.name(p)))} too, based on ${g.name(path!)}.` : undefined;
};

export type Actions = ReturnType<typeof useActions>;
/** The gestures as the Studio was last drawn: those that know what was just made. */
const latest: { current: Actions | null } = { current: null };
/** The gestures once they know an entry that was just made; null after a few seconds without it. */
export async function knowing(path: string): Promise<Actions | null> {
  for (let n = 0; n < 200; n++) {
    if (latest.current?.knows(path)) return latest.current;
    await new Promise((go) => requestAnimationFrame(go));
  }
  return null;
}

export function useActions() {
  const studio = useStudio();
  const ui = useUi();
  const { fail } = useNotices();
  return useMemo(() => {
    const { edit, editModel, views } = studio;
    const graph = (): StudioGraph => {
      if (!studio.g) throw new Error('The content is not read yet');
      return studio.g;
    };
    const entryChoice = (g: StudioGraph, path: string, run: () => void, sub?: string): Choice => {
      const look = g.look(path);
      return { key: path, label: look.name, sub: sub ?? look.sub, look, run };
    };

    /** What is new is opened, to be named; what was there stays a link of the node at hand. */
    const opened = (owner: string | null, id: string, isNew: boolean) => {
      if (!isNew && owner) return;
      ui.setFresh(isNew ? id : null);
      // Made in what is open, it is chosen there; made on its own, it is gone to.
      if (owner && refOf(owner).kind === 'entry') ui.mark(id);
      else ui.open(id);
    };

    const make = async (owner: string | null, title: string, message: string, at: (d: Draft) => Parameters<typeof createEntry>[1], after?: (d: Draft, path: string) => Promise<void>) => {
      let made = '';
      const ok = await edit(message, async (d) => {
        made = await createEntry(d, at(d));
        await after?.(d, made);
      });
      if (ok && made) opened(owner, made, true);
    };

    /** A new entry that has all of another but its name: of its type, or of a kind of it. */
    const basedOn = (anchor: Anchor, path: string, q: string, types: string[]): (Choice & { type: string })[] => {
      const g = graph();
      return types.map((t) => {
        const title = q || `New ${lower(g.label(t))}`;
        return { key: `based:${t}`, type: t, label: q ? `New ${lower(g.label(t))} “${q}”` : title, isNew: true, run: () => {
            const made = (more: object, where = '') => void make(null, title, `Created ${title}${where}, based on ${g.name(path)}`, () => ({ type: t, title, basedOn: path, ...more }));
            // It goes beside the one it is based on; a prototype stands nowhere that could hold it.
            if (livesInOwner(g.mm, t) && g.prototype(path)) return makeIn(anchor, t, (p) => (p ? made({ parent: p }, ` in ${g.name(p)}`) : made({ prototype: true })));
            made({});
          } };
      });
    };
    const newBasedOn = (anchor: Anchor, path: string) => {
      const g = graph();
      ui.pop(anchor, <Picker title={`Based on ${g.name(path)}`} placeholder="Name it" items={(q) => basedOn(anchor, path, q, g.concrete(g.entry(path)!.type))} note={`It has all that ${g.name(path)} has, and gets each change of it. You change only what differs.`} />);
    };

    /** What lives only in the entry it belongs to is made in one: which, is asked first. Null: in none, as a prototype. `moved`: the prototype that is to be an ordinary entry again. */
    const makeIn = (anchor: Anchor, type: string, run: (owner: string | null) => void, moved?: string) => {
      const g = graph();
      const label = lower(g.label(type));
      const owners = g.all().filter((p) => ownsType(g.mm, g.entry(p)!.type, type) && hasRoom(g.entries, g.mm, p, type));
      const may = g.types().filter((t) => !g.mm.types[t]!.abstract && ownsType(g.mm, t, type)).map((t) => lower(g.label(t)));
      ui.pop(
        anchor,
        <Picker
          title={`Where does ${moved ? g.name(moved) : `the new ${label}`} belong?`}
          placeholder={`Find its ${may.join(' or ')}`}
          items={(q) => [
            ...owners.filter((p) => matches(q, g.name(p), g.look(p).sub)).map((p) => entryChoice(g, p, () => run(p))),
            ...(moved ? [] : [{ key: 'alone', label: 'In none: a prototype', sub: 'a pattern for others', sign: 'frame' as const, run: () => run(null) }]),
          ]}
          note={owners.length ? `It lives only there, and is deleted with it.${moved ? '' : ' A prototype stands on its own, and applications do not get it.'}` : g.all().some((p) => ownsType(g.mm, g.entry(p)!.type, type)) ? `Each ${may.join(' or ')} has its ${label}, and may have one only.` : `Make a ${may.join(' or a ')} first: a ${label} lives only in one.`}
        />,
      );
    };

    /** What a group can get: what exists already, and something new of each of its types. */
    const choicesOf = (anchor: Anchor, owner: string | null, group: NodeGroup) => {
      const g = graph();
      const own = owner && refOf(owner).kind === 'entry' ? owner : null;
      const name = own ? g.name(own) : '';
      // What is made in a view passes its rules, where they name a value.
      const rules = !own && ui.at.level === 'content' && ui.at.view && views[ui.at.view] ? (asSteps(views[ui.at.view]!, g).where ?? []) : [];
      const exists = own ? attachable(g, own, group) : [];
      const twice = (n: string) => exists.filter((x) => g.name(x.path) === n).length > 1;
      return (q: string): { old: Choice[]; made: (Choice & { type: string })[] } => {
        const there = exists.filter((x) => matches(q, g.name(x.path), g.look(x.path).sub));
        const few = q ? 40 : 8;
        const part = there.length > few ? `Attach existing: ${few} of ${there.length}, type to find the rest` : 'Attach existing';
        const old = there.slice(0, few).map(({ path: p, how, of }): Choice => {
          const at = (sub: string, run: () => void): Choice => ({ ...entryChoice(g, p, run, sub), key: `${group.key}:${p}`, part });
          if (how === 'share') return at(`of ${g.name(of!)}: both will share it`, () => void edit(`${name} shares ${g.name(p)} with ${g.name(of!)}`, (d) => share(d, p, own!, group.relation!)));
          if (how === 'move') return at(of ? `moves here from ${g.name(of)}` : 'will be its own', () => relocate(p, `${name} holds ${g.name(p)}`, (d) => giveTo(d, p, own!)));
          const users = g.wholes(p).map((x) => g.name(x));
          const hidden = !!group.relation && !!g.base(own!) && !!g.entry(own!)!.overrides?.[group.relation]?.hide?.includes(p);
          const used = hidden ? 'hidden here' : !group.part ? '' : users.length ? `in ${some(users)}` : 'unused';
          // Two of one name are told apart by their folders.
          const folder = twice(g.name(p)) ? p.slice(p.lastIndexOf('/') + 1) : '';
          return at([folder, used].filter(Boolean).join(', ') || g.look(p).sub, () => void edit(`Added ${g.name(p)} to ${name}`, (d) => link(d, own!, group.relation!, p)));
        });
        // The type that is asked for by its name comes before those something could be named so.
        const asked = (t: string) => Number(!!q && matches(q, g.label(t)));
        const types = group.can.filter((t) => !q || there.length < 6 || asked(t)).sort((a, b) => asked(b) - asked(a));
        const made = types.map((t): Choice & { type: string } => {
          const named = q !== '' && !matches(q, g.label(t));
          const title = named ? q : `New ${lower(g.label(t))}`;
          return {
            key: `new:${group.key}:${t}`,
            type: t,
            label: named ? `New ${lower(g.label(t))} “${q}”` : title,
            isNew: true,
            ...(own ? { part: 'Make new' } : {}),
            run: () => {
              const then = rules.length ? (d: Draft, path: string) => follow(d, path, rules) : undefined;
              if (!own && livesInOwner(g.mm, t)) return makeIn(anchor, t, (p) => void make(null, title, p ? `Created ${title} in ${g.name(p)}` : `Created the prototype ${title}`, () => ({ type: t, title, ...(p ? { parent: p } : { prototype: true }) }), then));
              void make(
                owner,
                title,
                own ? `Created ${title} in ${name}` : `Created ${title}`,
                () => ({ type: t, title, ...(group.way === 'kids' ? { parent: own! } : own ? { from: { path: own, relation: group.relation! } } : {}) }),
                then,
              );
            },
          };
        });
        return { old, made };
      };
    };

    /** New first, as there may be nothing yet; once letters are typed, what they find, unless they name a type. */
    const inOrder = (g: StudioGraph, q: string, old: Choice[], made: (Choice & { type: string })[]): Choice[] =>
      q && !made.some((c) => matches(q, g.label(c.type))) ? [...old, ...made] : [...made, ...old];

    /** The one window that adds: something new, or what exists, for one group or for all that an entry has. `like`: the entry that another may be based on. `start`: the name that is typed already. */
    const offer = (anchor: Anchor, owner: string | null, groups: NodeGroup[], { title, like = null, rest, start }: { title: string; like?: string | null; rest?: (q: string) => Choice[]; start?: string }) => {
      const g = graph();
      const own = owner && refOf(owner).kind === 'entry' ? owner : null;
      const choices = groups.map((x) => ({ x, of: choicesOf(anchor, owner, x) }));
      /** A type that fits in two ways is told apart by how. */
      const how = (x: NodeGroup, t: string) => (groups.filter((y) => y.can.includes(t)).length < 2 ? undefined : x.way === 'kids' ? 'only its own' : x.relation && groups.filter((y) => y.way === 'out' && y.can.includes(t)).length > 1 ? lower(x.label) : 'can be shared');
      const items = (q: string): Choice[] => {
        const found = choices.map(({ x, of }) => ({ x, ...of(q) }));
        const made = found.flatMap(({ x, made }) => made.map((c) => ({ ...c, sub: how(x, c.type) })));
        const asked = (c: { type: string }) => Number(!!q && matches(q, g.label(c.type)));
        return [...inOrder(g, q, found.flatMap(({ old }) => old), made.sort((a, b) => asked(b) - asked(a))), ...(like ? basedOn(anchor, like, q, [g.entry(like)!.type]).map((c) => ({ ...c, part: `Another, based on ${g.name(like)}` })) : []), ...(rest?.(q) ?? [])];
      };
      ui.pop(anchor, <Picker title={title} placeholder={own ? 'Name it, or find what is there' : 'Name it'} items={items} note={alsoIn(g, own)} start={start} />);
    };

    /** The + of a group: that window, for this group alone. */
    const add = (anchor: Anchor, owner: string | null, group: NodeGroup, start?: string) => {
      const own = owner && refOf(owner).kind === 'entry' ? owner : null;
      offer(anchor, owner, [group], { title: own ? `Add to ${graph().name(own)}: ${lower(group.label)}` : 'New', start });
    };

    /** Gives a new entry the values the rules of its view ask for. */
    const follow = async (d: Draft, path: string, rules: Rule[]) => {
      for (const r of rules) {
        if (r.not || r.is === undefined) continue;
        if (r.field && r.field !== 'body') await setField(d, path, r.field, r.is);
        if (r.relation && d.g.mm.relations[r.relation]) await link(d, path, r.relation, String(r.is));
      }
    };

    // ---------- the model ----------
    /** A type just made is chosen on the graph; one that was not named yet is named there. */
    const onGraph = (type: string, named: boolean) => {
      ui.setFresh(named ? null : typeNode(type));
      ui.build(type);
    };
    /** `then`: told its name before it is drawn. */
    const newType = (anchor: Anchor, group?: string, then?: (type: string) => void, start?: string) => {
      const items = (q: string): Choice[] => [
        {
          key: 'new',
          label: q ? `New type “${q}”` : 'New type',
          isNew: true,
          run: () => {
            const words = q || 'New type';
            let made = '';
            void editModel(`Added the type ${words}`, (mm) => {
              const a = addType(mm, words, group);
              if (a && a.name !== made) {
                made = a.name;
                then?.(made);
              }
              return a?.mm ?? mm;
            }).then((ok) => ok && made && onGraph(made, !!q));
          },
        },
      ];
      ui.pop(anchor, <Picker title={group ? `New type in ${human(group)}` : 'New type'} placeholder="Name it, such as Opening hours" items={items} start={start} />);
    };

    /** The + with a type chosen: the one window that gives it another type, new or there already. `to`: which, where it is known. `group`: where a new one goes. */
    const giveType = (anchor: Anchor, type: string, more: { to?: string; start?: string; group?: string; placed?: (made: string) => void; on?: () => () => void } = {}) => {
      const g = graph();
      const group = more.group ?? ((ui.at.level === 'model' && ui.at.view) || g.mm.types[type]!.group);
      ui.pop(anchor, <AddType type={type} {...more} group={group} />, { label: `Add to ${g.label(type)}` });
    };

    /** `then`: told the key of what was made. */
    const newField = (anchor: Anchor, type: string, then: (name: string) => void) => {
      const g = graph();
      const items = (q: string): Choice[] =>
        KINDS.map((k) => ({
          key: k.type,
          label: q ? `“${q}”` : k.label,
          sub: q ? k.label : undefined,
          isNew: true,
          run: () => {
            let made = '';
            void editModel(`Added ${q || lower(k.label)} to ${g.label(type)}`, (mm) => {
              const a = addField(mm, type, q || k.label, k.type);
              made = a.name;
              return a.mm;
            }).then((ok) => ok && then(made));
          },
        }));
      ui.pop(anchor, <Picker title={`New attribute of ${lower(g.label(type))}`} placeholder="Name it, such as Opening date" items={items} note="Then pick what is kept in it." />);
    };

    /** Takes a node out of a group: the link goes, the node stays. */
    const cut = (owner: string, group: Pick<NodeGroup, 'relation'>, id: string) => {
      const g = graph();
      void edit(`Took ${g.name(id)} out of ${g.name(owner)}`, (d) => unlink(d, owner, group.relation!, id));
    };

    const move = (owner: string, group: Pick<NodeGroup, 'relation' | 'way'>, id: string, index: number) =>
      void edit(`Moved ${graph().name(id)} in ${graph().name(owner)}`, (d) => (group.way === 'kids' ? placeChild(d, owner, id, index) : placeLink(d, owner, group.relation!, id, index)));

    /** Who sees it: an audience, a market, a screen, a time. */
    const limit = (anchor: Anchor, path: string) => {
      const g = graph();
      const e = g.entry(path)!;
      const name = g.name(path);
      const today = new Date();
      today.setUTCHours(0, 0, 0, 0);
      const items = (q: string): Choice[] =>
        [
          ...g.limits(e.type).flatMap((r) =>
            g
              .targets(e.type, r)
              .flatMap((t) => g.of(t, false))
              .filter((p) => !g.to(path, r.name).includes(p))
              .map((p) => entryChoice(g, p, () => void edit(`${name}: ${lower(g.relationLabel(r))} ${g.name(p)}`, (d) => link(d, path, r.name, p)), g.relationLabel(r))),
          ),
          ...g
            .fields(e.type)
            .filter((f) => f.condition)
            .flatMap((f): Choice[] => {
              const label = g.fieldLabel(f);
              if (f.options) return f.options.map((o) => ({ key: `${f.name}:${o}`, label: human(o), sub: label, sign: 'eye', run: () => void edit(`${name}: ${lower(label)} ${o}`, (d) => setField(d, path, f.name, f.many ? [o] : o)) }));
              if (f.type === 'boolean') return [{ key: f.name, label, sub: 'yes', sign: 'eye', run: () => void edit(`${name}: ${lower(label)}`, (d) => setField(d, path, f.name, true)) }];
              if (f.type !== 'date' && f.type !== 'datetime') return [];
              return [{ key: f.name, label: `${label} a day`, sub: 'from today; change it in its details', sign: 'eye', run: () => void edit(`${name}: ${lower(label)}`, (d) => setField(d, path, f.name, f.type === 'date' ? today.toISOString().slice(0, 10) : today.toISOString())) }];
            }),
        ].filter((c) => matches(q, c.label, c.sub));
      ui.pop(anchor, <Picker title={`Who sees ${name}?`} placeholder="Find who, where, or on what screen" items={items} />);
    };

    /** An edit that gives an entry another path, as `run` says: where the person is follows it, with what is inside it. */
    const relocate = (path: string, message: string, run: (d: Draft) => Promise<string>) => {
      let now = path;
      const { path: at, on } = ui.at;
      const moved = (p: string) => (p === path || p.startsWith(`${path}/`) ? now + p.slice(path.length) : p);
      void edit(message, async (d) => {
        now = await run(d);
      }).then((ok) => ok && ui.go({ path: at.map(moved), on: on && moved(on) }, { replace: true }));
    };

    /** Makes an entry a prototype, which stands on its own, or an ordinary one again: then it may have to belong to one. It is gone to, where it is now. */
    const prototype = (anchor: Anchor, path: string, on: boolean) => {
      const g = graph();
      const name = g.name(path);
      const { type } = g.entry(path)!;
      const run = (owner?: string) => {
        let now = path;
        void edit(on ? `${name} is a prototype` : `${name} is no longer a prototype`, async (d) => void (now = await setPrototype(d, path, on, owner))).then((ok) => ok && now !== path && ui.open(now));
      };
      if (!on && g.prototype(path) && livesInOwner(g.mm, type)) return makeIn(anchor, type, (p) => p && run(p), path);
      run();
    };

    /** What can be done about whose an entry is: to share what belongs to one, to take out what is in a wrong folder, to give it to one that may have it as its own. */
    const belonging = (path: string): { label: string; title: string; run: (anchor: Anchor) => void }[] => {
      const g = graph();
      const { mm, entries } = g;
      const e = entries.get(path);
      if (!e) return [];
      const name = g.name(path);
      const owner = ownerOf(entries, mm, path);
      const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : null;
      if (owner) {
        if (e.abstract) return [{ label: `Take out of ${g.name(owner)}`, title: `A prototype stands on its own, not in ${g.name(owner)}. What is based on it stays as it is.`, run: (anchor) => prototype(anchor, path, true) }];
        if (!isShared(mm, e.type)) return [];
        return [{ label: 'Share', title: `It belongs to ${g.name(owner)} and is deleted with it. Shared, it stands on its own, and others may have it too.`, run: () => relocate(path, `${name} can be shared`, (d) => takeOut(d, path)) }];
      }
      const out = folder && !canContain(mm, entries.get(folder)?.type ?? null, e.type, e.abstract) && canContain(mm, null, e.type, e.abstract);
      const by = sharers(g, path);
      const owners = (by.length ? by : g.all()).filter((p) => p !== path && !p.startsWith(`${path}/`) && ownsType(mm, entries.get(p)!.type, e.type) && hasRoom(entries, mm, p, e.type));
      return [
        ...(out ? [{ label: 'Take out', title: `${g.name(folder)} may not hold it in its folder. Links to it follow.`, run: () => relocate(path, `Took ${name} out of the folder of ${g.name(folder)}`, (d) => takeOut(d, path)) }] : []),
        ...(owners.length && by.length < 2 && !e.abstract
          ? [
              {
                label: 'Put in…',
                title: 'Let it belong to one entry: it lives only there, and is deleted with it',
                run: (anchor: Anchor) =>
                  ui.pop(anchor, <Picker title={`${name} belongs to…`} placeholder="Find an entry" items={(q) => owners.filter((p) => matches(q, g.name(p), g.look(p).sub)).map((p) => entryChoice(g, p, () => relocate(path, `${name} belongs to ${g.name(p)}`, (d) => giveTo(d, path, p))))} note="It lives only there, and is deleted with it." />),
              },
            ]
          : []),
      ];
    };

    /** Deletes, or hides where its owner has it from its base. What a deletion does is said first, and done when the person says so. */
    const remove = (id: string, anchor?: Anchor) => {
      const g = graph();
      const ref = refOf(id);
      const i = ui.at.path.indexOf(id);
      /** To what it was in. */
      const leave = () => {
        const path = i >= 0 ? ui.at.path.slice(0, i) : ui.at.path;
        if (i === 0 && ui.at.level === 'content' && !ui.at.view && !ui.at.all) return ui.go(g.all().some((p) => p !== id) ? { ...START } : { ...START, all: true }, { replace: true });
        ui.go({ path, on: path.at(-1) ?? null }, { replace: true });
      };
      const at = anchor ?? { left: innerWidth / 2 - 170, top: innerHeight / 3, bottom: innerHeight / 3 };
      if (ref.kind === 'type') {
        const entries = g.of(ref.name, false);
        const run = async () => {
          if (entries.length && !(await edit(`Deleted the ${entries.length === 1 ? 'entry' : `${entries.length} entries`} of ${g.label(ref.name)}`, (d) => deleteAll(d, entries)))) return;
          if (await editModel(`Deleted the type ${g.label(ref.name)}`, (mm) => removeType(mm, ref.name))) leave();
        };
        return ui.pop(at, <Deleting id={id} run={() => void run()} />, { label: `Delete ${g.label(ref.name)}` });
      }
      const owner = g.standsIn(id);
      if (owner) return void edit(`Hid ${g.name(id)} in ${g.name(owner)}`, async (d) => void (await deleteEntries(d, id))).then((ok) => ok && leave());
      const places = g.places(id).length;
      const run = () => void edit(`Deleted ${g.name(id)}${places ? `, also from ${places === 1 ? 'the place' : `the ${places} places`} it was in` : ''}`, (d) => deleteAll(d, [id])).then((ok) => ok && leave());
      ui.pop(at, <Deleting id={id} run={run} />, { label: `Delete ${g.name(id)}` });
    };

    // ---------- views ----------
    const newViewOf = async (type: string, rules: Rule[] = []) => {
      const g = graph();
      const base = plural(g.label(type));
      const taken = new Set(Object.values(views).map((v) => viewTitle(v)));
      let title = base;
      for (let n = 2; taken.has(title); n++) title = `${base} ${n}`;
      const name = viewName(views, title);
      const ok = await edit(`Created the view ${title}`, (d) => saveView(d, { name, title, root: { type }, ...(rules.length ? { where: rules } : {}), follow: [] }));
      if (!ok) return;
      ui.setFresh(viewNode(name));
      ui.setFrame((f) => ({ ...f, section: 'Filter' }));
      ui.show({ view: name, on: null });
    };
    const newView = (anchor: Anchor) => {
      const g = graph();
      const used = g.types().filter((t) => g.of(t).length);
      const items = (q: string): Choice[] =>
        used
          .filter((t) => matches(q, g.label(t), plural(g.label(t))))
          .sort((a, b) => Number(!!g.mm.types[a]!.extends) - Number(!!g.mm.types[b]!.extends))
          .map((t) => ({ key: t, label: plural(g.label(t)), sub: String(g.of(t).length), look: g.look(typeNode(t)), run: () => void newViewOf(t) }));
      ui.pop(anchor, <Picker title="A view of…" placeholder={used.slice(0, 2).map((t) => plural(g.label(t))).join(', ') + '…'} items={items} note="Then follow links and add rules. You see the result as you go." />);
    };
    const deleteView = (name: string) => {
      const v = views[name];
      if (v) void edit(`Deleted the view ${viewTitle(v)}`, (d) => removeView(d, name)).then((ok) => ok && ui.show({ all: true, on: null }));
    };

    /** Where the person is; a change is looked at, and what is made then stands on its own. */
    const here = () => (ui.at.change ? START : ui.at);
    /** Something new where the person is: in the chosen entry what it can have, on a shelf one of its kinds; a type in the model. `start`: the name that is typed already. */
    const create = (anchor: Anchor, start?: string) => {
      const g = graph();
      const at = here();
      if (at.level === 'model') {
        const type = chosenType(g, at);
        return type ? giveType(anchor, type, { start }) : newType(anchor, at.view || undefined, undefined, start);
      }
      const level = levelOf(g, at);
      const { owner } = level;
      const all = newTypes(g);
      // What is made elsewhere is one step away, and not among what fits here.
      const more = (q: string): Choice => ({ key: 'else', label: 'Something else…', sub: owner ? `not in ${g.name(owner)}` : 'of another kind', sign: 'more', run: () => add(anchor, null, { ...START_GROUP, can: all }, q) });
      // On the entry itself that is chosen, not on one that it stands in.
      const like = owner && owner === (at.on ?? at.path.at(-1)) ? owner : null;
      offer(anchor, owner, owner === null ? [{ ...START_GROUP, can: level.can }] : level.groups, { title: addsTo(g, at), like, rest: owner !== null || level.can.length < all.length ? (q) => [more(q)] : undefined, start });
    };

    /** ⌘K: goes to anything, makes it, or does it. */
    const find = (anchor: Anchor) => {
      const g = graph();
      const all = g.all();
      const adds = (q: string): Choice => ({ key: 'do:add', label: `${addsTo(g, here(), q)}…`, isNew: true, run: () => create(anchor, q) });
      const does: Choice[] = [
        adds(''),
        { key: 'do:all', label: 'See everything', sign: 'map', run: () => ui.show({ all: true, on: null }) },
        { key: 'do:split', label: ui.at.beside ? 'See it in one way' : 'See it in two ways, side by side', keys: '⌘\\', sign: 'split', run: () => ui.go({ beside: ui.at.beside ? null : ui.at.lens === 'nest' ? 'graph' : 'nest' }) },
        { key: 'do:side', label: ui.frame.side ? 'Fold the list away' : 'Show the list', keys: '⌘B', sign: 'left', run: () => ui.setFrame((f) => fold(f, 'side')) },
        { key: 'do:right', label: ui.frame.right ? 'Fold the details away' : 'Show the details', keys: '⌘I', sign: 'right', run: () => ui.setFrame((f) => fold(f, 'right')) },
        { key: 'do:bottom', label: ui.frame.bottom ? 'Fold the bottom panel away' : 'Show problems and data', keys: '⌘J', sign: 'low', run: () => ui.setFrame((f) => fold(f, 'bottom')) },
        { key: 'do:alone', label: 'Show only the document', sign: 'frame', run: () => ui.setFrame((f) => ({ ...f, side: false, right: false, bottom: false })) },
        ...(studio.canUndo ? [{ key: 'do:undo', label: 'Undo the last edit', sub: studio.log.at(-1), keys: '⌘Z', sign: 'undo' as const, run: () => void studio.undo() }] : []),
      ];
      const items = (q: string): Choice[] => {
        const says = (p: string) => g.entry(p)!.body.toLowerCase().includes(q.toLowerCase());
        const near = q ? [] : [...new Set([...(ui.at.on ? [ui.at.on] : []), ...[...ui.at.path].reverse()])].filter((id) => g.entries.has(id));
        const found = q ? all.filter((p) => matches(q, g.name(p), g.look(p).sub) || (q.length > 2 && says(p))) : near;
        const rank = (p: string) => (g.name(p).toLowerCase().startsWith(q.toLowerCase()) ? 0 : matches(q, g.name(p)) ? 1 : 2);
        if (q) found.sort((a, b) => rank(a) - rank(b));
        return [
          ...found.slice(0, 24).map((p) => entryChoice(g, p, () => ui.open(p))),
          ...Object.values(views)
            .filter((v) => matches(q, viewTitle(v)))
            .map((v): Choice => ({ key: viewNode(v.name), label: viewTitle(v), sub: 'View', sign: 'eye', run: () => ui.show({ view: v.name, on: null }) })),
          ...(q ? g.types().filter((t) => matches(q, g.label(t))).slice(0, 8) : []).map((t): Choice => ({ key: `type:${t}`, label: g.label(t), sub: 'Type in the model', look: g.look(typeNode(t)), run: () => ui.open(typeNode(t)) })),
          ...does.filter((c) => matches(q, c.label)),
          // In the window that adds, with the name filled in: it goes where that window says.
          ...(q ? [adds(q)] : []),
        ];
      };
      ui.pop(anchor, <Picker placeholder="An entry, a type, a view, or what to do" items={items} />, { palette: true, label: 'Find or do anything' });
    };

    /** Whether the content as these gestures know it has the entry: one just made is known only once the Studio has read it. */
    const knows = (path: string) => !!studio.g?.entries.has(path);
    const acts = { add, newBasedOn, prototype, relocate, belonging, create, newType, giveType, newField, cut, move, limit, remove, newView, newViewOf, deleteView, find, knows };
    latest.current = acts;
    return acts;
  }, [studio, ui, fail]);
}
