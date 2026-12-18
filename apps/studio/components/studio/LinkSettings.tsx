'use client';
import type { Field } from '@foligraph/core';
import { useGraph } from '@/lib/studio/session';
import { Value } from './Value';

/** What is said on one link. */
export function LinkSettings({ path, relation, to, save }: { path: string; relation: string; to: string; save: (prop: Field, value: Parameters<React.ComponentProps<typeof Value>['save']>[0]) => unknown }) {
  const g = useGraph();
  const r = g.mm.relations[relation]!;
  const edge = g.edge(path, relation, to);
  return (
    <>
      <h4>
        {g.name(to)} in {g.name(path)}
      </h4>
      <dl className="link-props">
        {(r.props ?? []).map((p) => (
          <div key={p.name}>
            <dt title={p.description}>{g.fieldLabel(p)}</dt>
            <dd>
              <Value field={p} label={g.fieldLabel(p)} value={edge?.props?.[p.name]} save={(v) => save(p, v)} />
            </dd>
          </div>
        ))}
      </dl>
    </>
  );
}
