import { useId } from 'react';

/**
 * The leaf of Foligraph (brand/foligraph-leaf.svg): a page whose veins are a tree of entries.
 * The veins are cut out, so the ground shows through them; it takes the colour of the text around it.
 */
export function Leaf({ className }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="6 8 50 50" className={className} aria-hidden="true">
      <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width="64" height="64">
        <rect width="64" height="64" fill="#fff" />
        <path d="M14 50L40 24M23 41V29M30 34H43" stroke="#000" strokeWidth="3.2" strokeLinecap="round" fill="none" />
        <circle cx="40.5" cy="23.5" r="4" />
        <circle cx="23" cy="28.5" r="4" />
        <circle cx="43.5" cy="34" r="4" />
      </mask>
      <g mask={`url(#${id})`} fill="currentColor">
        <path d="M10 54C10 30 24 10 54 10C54 40 34 54 10 54Z" />
        <path d="M8.5 55.5L14 50" stroke="currentColor" strokeWidth="4" strokeLinecap="round" />
      </g>
    </svg>
  );
}

/** The leaf and the name, as in brand/foligraph-logo-dark.svg; the name is live text in the brand's display font. */
export function Logo() {
  return (
    <span className="logo">
      <Leaf />
      <span>foligraph</span>
    </span>
  );
}
