/** The small pictures of the workspace: 16px line icons, and the coloured tile that says what a node is. */
import type { NodeLook } from '@/lib/studio/graph';
import { AssetImage } from '../AssetImage';

const PATHS = {
  site: <><circle cx="8" cy="8" r="6" /><path d="M2 8h12M8 2c4 4 4 8 0 12M8 2c-4 4-4 8 0 12" /></>,
  page: <path d="M4 2h5l3 3v9H4zM9 2v3h3M6 8.5h4M6 11h4" />,
  frame: <><rect x="2" y="2.5" width="12" height="11" rx="1.5" /><path d="M2 6h12M6 6v7.5" /></>,
  folder: <path d="M2 4.500h4l1.500 1.500H14v7H2z" />,
  rows: <><rect x="2" y="3" width="12" height="4" rx="1" /><rect x="2" y="9.5" width="12" height="3.5" rx="1" /></>,
  list: <><rect x="2" y="2.500" width="3.500" height="3.500" rx="1" /><rect x="2" y="9.500" width="3.500" height="3.500" rx="1" /><path d="M8 4.200h6M8 11.200h6" /></>,
  link: <path d="M6.500 9.500l3-3M7 4.500l1-1a3 3 0 014.500 4.500l-1 1M9 11.500l-1 1A3 3 0 013.500 8l1-1" />,
  nest: <><rect x="1.500" y="2" width="13" height="12" rx="1.500" /><rect x="4" y="6.200" width="4" height="5.300" rx=".6" /><path d="M10.500 6.500h1.500M10.500 11.200h1.500" /></>,
  map: <><circle cx="3.500" cy="8" r="1.800" /><circle cx="12" cy="3.500" r="1.800" /><circle cx="12" cy="12.500" r="1.800" /><path d="M5.200 7.200l5-2.800M5.200 8.800l5 2.800" /></>,
  graph: <><circle cx="8.500" cy="8" r="2.300" /><circle cx="3" cy="3.500" r="1.300" /><circle cx="13" cy="3" r="1.300" /><circle cx="3.500" cy="13" r="1.300" /><circle cx="13" cy="12.500" r="1.300" /><path d="M6.700 6.600L4 4.400M10 6.300L12.100 4M6.900 9.700L4.500 12.100M10.200 9.500L12 11.500" /></>,
  grid: <><rect x="2" y="2" width="5" height="5" rx="1" /><rect x="9" y="2" width="5" height="5" rx="1" /><rect x="2" y="9" width="5" height="5" rx="1" /><rect x="9" y="9" width="5" height="5" rx="1" /></>,
  table: <><rect x="2" y="3" width="12" height="10" rx="1.500" /><path d="M2 6.500h12M2 9.800h12M6.500 3v10" /></>,
  data: <path d="M5.500 3C3 3 5 7 2.500 8 5 9 3 13 5.500 13M10.500 3C13 3 11 7 13.500 8 11 9 13 13 10.500 13" />,
  find: <><circle cx="7" cy="7" r="4.500" /><path d="M10.500 10.500L14 14" /></>,
  plus: <path d="M8 3v10M3 8h10" />,
  minus: <path d="M3 8h10" />,
  wave: <path d="M3 9.300c1.700-3.600 3.300-3.600 5-1.300s3.300 2.300 5-1.300" />,
  fit: <path d="M2.500 6V2.500H6M10 2.500h3.500V6M13.500 10v3.500H10M6 13.500H2.500V10" />,
  again: <path d="M13 8a5 5 0 11-1.600-3.700M13 2v3h-3" />,
  x: <path d="M4 4l8 8M12 4l-8 8" />,
  eye: <><path d="M1.500 8S4 3.500 8 3.500 14.500 8 14.500 8 12 12.500 8 12.500 1.500 8 1.500 8z" /><circle cx="8" cy="8" r="2" /></>,
  trash: <path d="M3 4.500h10M6.500 4.500V2.500h3v2M4.500 4.500l.5 9h6l.5-9" />,
  more: <path d="M3.500 8h.01M8 8h.01M12.500 8h.01" strokeWidth={2.4} />,
  kinds: <><path d="M8 2l3 4.500H5z" /><path d="M8 6.500V10M3.500 13.500V10h9v3.500" /></>,
  tag: <path d="M2.500 2.500H8L13.500 8 8 13.500 2.500 8zM5.500 5.500h.01" />,
  alert: <path d="M8 2.500L14.500 13.500h-13zM8 6.500v3M8 11.500v.01" />,
  write: <path d="M3 13l.8-3L11 2.800 13.200 5 6 12.200zM9.500 4.300l2.200 2.200" />,
  to: <path d="M2.500 8h11M9.500 4l4 4-4 4" />,
  from: <path d="M13.500 8h-11M6.500 4l-4 4 4 4" />,
  chev: <><path d="M6 4l4 4-4 4"/></>,
  back: <><path d="M10 4L6 8l4 4"/></>,
  content: <><path d="M5 4.500V2h5.500L13 4.500V11.500h-3"/><path d="M3 4.500h5L10 6.500V14H3z"/></>,
  views: <><path d="M2 3h12L9.600 8.500V13.500l-3.200-1.700V8.500z"/></>,
  model: <><rect x="5.500" y="1.500" width="5" height="4" rx="1"/><rect x="1.500" y="10.500" width="5" height="4" rx="1"/><rect x="9.500" y="10.500" width="5" height="4" rx="1"/><path d="M8 5.500V8M4 10.500V8h8v2.500"/></>,
  changes: <><circle cx="4.500" cy="3.500" r="1.700"/><circle cx="4.500" cy="12.500" r="1.700"/><circle cx="11.500" cy="5.500" r="1.700"/><path d="M4.500 5.200v5.600M11.500 7.200c0 2.600-3.500 2.400-6.500 3.800"/></>,
  left: <><rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M6 2.500v11"/></>,
  right: <><rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M10 2.500v11"/></>,
  low: <><rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M1.500 9.500h13"/></>,
  split: <><rect x="1.5" y="2.5" width="13" height="11" rx="1.5"/><path d="M8 2.500v11"/></>,
  fold: <><rect x="2" y="4.500" width="9.500" height="9" rx="1.500"/><path d="M5 2.500h7A1.500 1.500 0 0113.500 4v7M4.500 9h4.500"/></>,
  undo: <><path d="M3 6.500h6.500a3.500 3.500 0 010 7H6M5.500 4L3 6.500 5.500 9"/></>,
  theme: <><circle cx="8" cy="8" r="5.500"/><path d="M8 2.500v11A5.500 5.500 0 008 2.500z" fill="currentColor"/></>,
  lock: <><rect x="3.500" y="7" width="9" height="6.500" rx="1.500"/><path d="M5.500 7V5a2.500 2.500 0 015 0v2"/></>,
  unlock: <><rect x="3.500" y="7" width="9" height="6.500" rx="1.500"/><path d="M5.500 7V4.500a2.500 2.500 0 014.700-1.200"/></>,
  ok: <><path d="M3 8.500l3.500 3.500L13 4.500"/></>,
} as const;

export type SignName = keyof typeof PATHS;

export function Sign({ name, label }: { name: SignName; label?: string }) {
  return (
    <svg className={`sign s-${name}`} viewBox="0 0 16 16" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} focusable="false">
      {PATHS[name]}
    </svg>
  );
}

/** What a node is, at a glance: its picture, its kind's icon, or the first letters of its kind. */
export function Tile({ look, plain, sign, big }: { look: Pick<NodeLook, 'hue' | 'glyph' | 'letters' | 'picture'>; plain?: boolean; sign?: SignName; big?: boolean }) {
  const kind = (
    <span className={`tile${big ? ' big' : ''}`} style={{ '--h': look.hue } as React.CSSProperties} aria-hidden="true">
      {sign || look.glyph ? <Sign name={(sign ?? look.glyph)!} /> : look.letters}
    </span>
  );
  if (plain || !look.picture) return kind;
  return (
    <span className="tile pic" aria-hidden="true">
      <AssetImage name={look.picture}>{kind}</AssetImage>
    </span>
  );
}

/** A picture much wider than high (a logo) is shown whole; any other fills its place. Called when it has loaded. */
export function markWhole(e: React.SyntheticEvent<HTMLElement>) {
  const i = e.target as HTMLImageElement;
  if (i.naturalWidth > i.naturalHeight * 3) e.currentTarget.dataset.whole = '';
  else delete e.currentTarget.dataset.whole;
}
