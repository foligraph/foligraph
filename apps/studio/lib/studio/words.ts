/** Names as people read them: from a type's or a field's key, and more than one of them. Pure. */

/** "new-games" → "New games", "ctaLabel" → "Cta label". */
export function human(s: string): string {
  const words = s.replace(/[-_]+/g, ' ').replace(/([a-z0-9])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`);
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Words typed for a name, as a label: "author" → "Author". */
export const titled = (s: string): string => s.trim().replace(/^\p{Ll}/u, (c) => c.toUpperCase());

/** For the middle of a sentence; an abbreviation stays as it is. */
export const lower = (s: string): string => (/^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));

/** More than one of what a label names. */
export function plural(label: string): string {
  if (/(s|information|content|media|news|data)$/i.test(label)) return label;
  if (/[^aeiou]y$/.test(label)) return `${label.slice(0, -1)}ies`;
  return label + (/(x|ch|sh|hero)$/i.test(label) ? 'es' : 's');
}

/** "3 pages", "1 page". */
export const count = (n: number, label: string): string => `${n} ${n === 1 ? label : plural(label)}`;

/** A list for a sentence: "Lobby, Slots and 3 more". */
export function some(names: string[], max = 2): string {
  return names.length > max + 1 ? `${names.slice(0, max).join(', ')} and ${names.length - max} more` : names.join(', ');
}

/** A key from words: "Opening date" → "openingDate"; "" when nothing is left of them. */
export function keyOf(words: string): string {
  const parts = words
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
  const key = parts.map((w, i) => (i ? w.charAt(0).toUpperCase() + w.slice(1) : w.charAt(0).toLowerCase() + w.slice(1))).join('');
  return key.replace(/^[0-9]+/, '');
}
