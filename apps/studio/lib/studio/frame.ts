/**
 * The parts around the document: which of them are open, how wide they are,
 * and which section of the details is. Kept in the browser, not in the
 * address: they belong to the person, not to the place. Pure.
 */
import type { Act } from './place';

export type Part = 'side' | 'right' | 'bottom';
export type Tab = 'problems' | 'data';

export interface Frame {
  /** The place at the left edge whose list is shown. */
  act: Act;
  /** Open, or folded away. */
  side: boolean;
  right: boolean;
  bottom: boolean;
  tab: Tab;
  size: Record<Part, number>;
  /** The section of the details that is open; null: the first; "": none. */
  section: string | null;
}

export const EDGES: Record<Part, { usual: number; min: number; max: number }> = {
  side: { usual: 272, min: 190, max: 520 },
  right: { usual: 344, min: 250, max: 560 },
  bottom: { usual: 168, min: 96, max: 560 },
};
const sizes = (): Frame['size'] => ({ side: EDGES.side.usual, right: EDGES.right.usual, bottom: EDGES.bottom.usual });

/** As it is first opened. */
export const FRAME: Frame = { act: 'content', side: true, right: true, bottom: false, tab: 'problems', size: sizes(), section: null };

export const fold = (f: Frame, part: Part, open = !f[part]): Frame => (f[part] === open ? f : { ...f, [part]: open });

/** Whether an edge dragged here folds its part away: well inside its smallest size. */
export const foldsAt = (part: Part, size: number) => size < EDGES[part].min * 0.55;
export const within = (part: Part, size: number) => Math.round(Math.max(EDGES[part].min, Math.min(EDGES[part].max, size)));
/** A part after its edge was dragged to make it this wide or high. */
export const dragged = (f: Frame, part: Part, size: number): Frame => (foldsAt(part, size) ? fold(f, part, false) : { ...fold(f, part, true), size: { ...f.size, [part]: within(part, size) } });

/** The panel at the bottom, opened on one of its tabs; asked for again, folded away. */
export const showTab = (f: Frame, tab: Tab): Frame => ({ ...f, tab, bottom: !(f.bottom && f.tab === tab) });

/** Which of these sections is open: the one left open before where there is one, else the first. */
export const openSection = (names: string[], section: string | null): string | null => (section === '' ? null : section !== null && names.includes(section) ? section : (names[0] ?? null));

/** What was kept, with anything that does not read as a frame left out. */
export function readFrame(text: string | null): Frame {
  let kept: Partial<Frame> = {};
  try {
    kept = (JSON.parse(text ?? '{}') as Partial<Frame> | null) ?? {};
  } catch {
    /* what cannot be read starts again */
  }
  const yes = (k: Part) => (typeof kept[k] === 'boolean' ? (kept[k] as boolean) : FRAME[k]);
  const size = sizes();
  for (const k of Object.keys(size) as Part[]) if (Number.isFinite(kept.size?.[k])) size[k] = within(k, kept.size![k]);
  return {
    act: (['content', 'views', 'model', 'changes'] as const).find((a) => a === kept.act) ?? FRAME.act,
    side: yes('side'),
    right: yes('right'),
    bottom: yes('bottom'),
    tab: kept.tab === 'data' ? 'data' : 'problems',
    size,
    section: typeof kept.section === 'string' ? kept.section : null,
  };
}
