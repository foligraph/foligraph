'use client';
/**
 * The signs of a change over what is drawn: what came, what went and what
 * says something else, each by a colour and by a sign, so that neither is
 * needed to read the other.
 */
import { createContext, useContext } from 'react';
import type { Comparison, Sign } from '@/lib/studio/compare';
import { Sign as Icon, type SignName } from './Glyph';

export interface Marks {
  /** What became of a node in a place: of the node itself, or of its link to what holds it there. */
  sign: (id: string, holder?: string | null) => Sign | null;
  /** What became of the tie between two. */
  tie: (a: string, b: string) => Sign | null;
}

/** What went is said first: it may have gone from here only. */
const FIRST: Sign[] = ['removed', 'added', 'changed'];
export function marksOf(c: Comparison): Marks {
  const tie = (a: string, b: string) => c.tie(a, b) ?? null;
  return {
    tie,
    sign: (id, holder) => {
      const both = [c.signs.get(id), holder ? tie(holder, id) : null];
      return FIRST.find((s) => both.includes(s)) ?? null;
    },
  };
}

/** Null: what is drawn is no change, so nothing in it has a sign. */
export const MarksContext = createContext<Marks | null>(null);
export const useMarks = () => useContext(MarksContext);

/** How it is drawn: "" where nothing is compared, "calm" for what is the same in both. */
export const markClass = (marks: Marks | null, sign: Sign | null): string => (marks ? ` ${sign ? `is-${sign}` : 'calm'}` : '');

const LOOKS: Record<Sign, { icon: SignName; label: string }> = { added: { icon: 'plus', label: 'Added' }, changed: { icon: 'wave', label: 'Changed' }, removed: { icon: 'minus', label: 'Removed' } };
export const signLabel = (s: Sign) => LOOKS[s].label;

export function Mark({ sign, n }: { sign: Sign; n?: number }) {
  const { icon, label } = LOOKS[sign];
  return (
    <span className={`mk ${sign}${n === undefined ? '' : ' of'}`} role="img" aria-label={n === undefined ? label : `${n} ${label.toLowerCase()}`}>
      <Icon name={icon} />
      {n}
    </span>
  );
}
