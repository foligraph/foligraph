'use client';
/**
 * What a deletion does, said before it is done: what goes with it, where it
 * is taken out of, and what was based on it. Nothing is deleted until the
 * person says so.
 */
import { subtypesOf } from '@foligraph/core';
import { deletionOf } from '@/lib/studio/edits';
import { removeType } from '@/lib/studio/model';
import { useGraph } from '@/lib/studio/session';
import { count, lower } from '@/lib/studio/words';
import { Tile } from './Glyph';
import { useUi } from './Ui';

const SHOWN = 6;

/** A few by name, and how many more. */
function Names({ ids }: { ids: string[] }) {
  const g = useGraph();
  return (
    <ul className="gone-list">
      {ids.slice(0, SHOWN).map((p) => (
        <li key={p}>
          <Tile look={g.look(p)} />
          <span>{g.name(p)}</span>
          <small>{g.look(p).sub}</small>
        </li>
      ))}
      {ids.length > SHOWN && <li className="more">and {ids.length - SHOWN} more</li>}
    </ul>
  );
}

/** `id`: an entry, or a type ("type:Page"). `run`: deletes it. */
export function Deleting({ id, run }: { id: string; run: () => void }) {
  const g = useGraph();
  const ui = useUi();
  const type = id.startsWith('type:') ? id.slice(5) : null;
  const entries = type ? g.of(type, false) : [id];
  const what = deletionOf(g, entries);
  const name = type ? g.label(type) : g.name(id);
  const kinds = type ? subtypesOf(g.mm, type).filter((t) => g.mm.types[t]!.extends === type) : [];
  const base = type ? g.mm.types[type]!.extends : undefined;
  const relations = type ? Object.keys(g.mm.relations).filter((r) => !removeType(g.mm, type).relations[r]) : [];
  const nothing = !what.along.length && !what.unlinked.length && !what.unbased.length && (!type || (!entries.length && !kinds.length && !relations.length));
  return (
    <div className="deleting">
      <h4>Delete {type ? `the type ${name}` : name}?</h4>
      {type && entries.length > 0 && (
        <section>
          <p>
            Its {count(entries.length, 'entry')} {entries.length === 1 ? 'is' : 'are'} deleted too:
          </p>
          <Names ids={entries} />
        </section>
      )}
      {what.along.length > 0 && (
        <section>
          <p>{type ? 'With them goes' : 'With it goes'} what is in {type ? 'them' : 'it'}:</p>
          <Names ids={what.along} />
        </section>
      )}
      {what.unlinked.length > 0 && (
        <section>
          <p>It is taken out of {count(what.unlinked.length, 'entry')}:</p>
          <Names ids={what.unlinked} />
        </section>
      )}
      {what.unbased.length > 0 && (
        <section>
          <p>Based on it, {what.unbased.length === 1 ? 'this keeps' : 'these keep'} all {what.unbased.length === 1 ? 'it has' : 'they have'} now, and {what.unbased.length === 1 ? 'is' : 'are'} based on nothing:</p>
          <Names ids={what.unbased} />
        </section>
      )}
      {kinds.length > 0 && (
        <section>
          <p>
            {kinds.map((k) => g.label(k)).join(', ')} {kinds.length === 1 ? 'stays, as a kind' : 'stay, as kinds'} of {base ? lower(g.label(base)) : 'nothing'}.
          </p>
        </section>
      )}
      {relations.length > 0 && (
        <section>
          <p>
            {relations.length === 1 ? 'A relation goes that leads' : `${relations.length} relations go that lead`} only from it or to it: {relations.map((r) => g.relationLabel(g.mm.relations[r]!)).join(', ')}.
          </p>
        </section>
      )}
      {nothing && <p>Nothing else is in it or links to it.</p>}
      <p className="note">Undo (⌘Z) brings it back.</p>
      <div className="pop-foot">
        <button type="button" className="btn" onClick={() => ui.pop(null)}>
          Cancel
        </button>
        <button
          type="button"
          className="btn danger"
          autoFocus
          onClick={() => {
            ui.pop(null);
            run();
          }}
        >
          Delete
        </button>
      </div>
    </div>
  );
}
