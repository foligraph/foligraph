'use client';
/** Ticks a few of many; none ticked stands for all of them. Kept when the box is closed. */
import { useEffect, useRef, useState } from 'react';

export function Choose({ title, all, chosen, none, onDone }: { title: string; all: { name: string; label: string }[]; chosen: string[] | null; none: string; onDone: (next: string[] | null) => void }) {
  const [on, setOn] = useState<string[] | null>(chosen);
  const latest = useRef({ on, onDone });
  latest.current = { on, onDone };
  const was = useRef(JSON.stringify(chosen));
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // After a development double mount the box is there again: nothing to keep yet.
      setTimeout(() => {
        const { on: now, onDone: done } = latest.current;
        if (!mounted.current && JSON.stringify(now) !== was.current) done(now);
      });
    };
  }, []);
  const toggle = (name: string) => {
    const next = (on ?? []).includes(name) ? (on ?? []).filter((n) => n !== name) : all.map((a) => a.name).filter((n) => n === name || (on ?? []).includes(n));
    setOn(next.length ? next : null);
  };
  return (
    <>
      <h4>{title}</h4>
      <div className="list ticks">
        <label>
          <input type="checkbox" checked={on === null} onChange={() => setOn(null)} />
          {none}
        </label>
        {all.map((a) => (
          <label key={a.name}>
            <input type="checkbox" checked={!!on?.includes(a.name)} onChange={() => toggle(a.name)} />
            {a.label}
          </label>
        ))}
      </div>
    </>
  );
}
