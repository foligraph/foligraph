'use client';
/** The details as an accordion: one section open, each folded one saying in short what is in it. */
import type { ReactNode } from 'react';
import { openSection } from '@/lib/studio/frame';
import { Sign } from './Glyph';
import { useUi } from './Ui';

export interface Part {
  /** What it is remembered by, as the one left open. */
  key: string;
  name: string;
  /** In short what is in it. */
  sum?: ReactNode;
  /** How much in it has to be put right. */
  bad?: number;
  tools?: ReactNode;
  body: ReactNode;
}

export function Accordion({ parts }: { parts: Part[] }) {
  const { frame, setFrame } = useUi();
  const open = openSection(parts.map((p) => p.key), frame.section);
  return (
    <div className="acc">
      {parts.map((p) => {
        const on = p.key === open;
        return (
          <section key={p.key} className={`ac${on ? ' open' : ''}`} aria-label={p.name}>
            <div className="ach">
              <button type="button" aria-expanded={on} onClick={() => setFrame((f) => ({ ...f, section: on ? '' : p.key }))}>
                <Sign name="chev" />
                <b>{p.name}</b>
                <span>{p.bad ? <em>{p.bad} to fix</em> : p.sum}</span>
              </button>
              {p.tools}
            </div>
            <div className="acb" inert={!on}>
              {p.body}
            </div>
          </section>
        );
      })}
    </div>
  );
}
