/** What two sequences have in common, and what is only in one of them: words of a text, lines of a filter, parts in their order. Pure. */

export type Side = 'same' | 'was' | 'is';
export interface Run<T> {
  side: Side;
  items: T[];
}

/** Comparing takes the product of both lengths: longer than this, what differs is told as a whole. */
const MOST = 4_000_000;

/** The shortest way from one to the other, in order: what stays, what went, what came. */
export function runs<T>(was: readonly T[], is: readonly T[], most = MOST): Run<T>[] {
  const out: Run<T>[] = [];
  const put = (side: Side, items: readonly T[]) => {
    if (!items.length) return;
    const last = out.at(-1);
    if (last?.side === side) last.items.push(...items);
    else out.push({ side, items: [...items] });
  };
  let start = 0;
  while (start < was.length && start < is.length && was[start] === is[start]) start++;
  let [a, b] = [was.length, is.length];
  while (a > start && b > start && was[a - 1] === is[b - 1]) (a--, b--);
  put('same', was.slice(0, start));
  const [left, right] = [was.slice(start, a), is.slice(start, b)];
  const [n, m] = [left.length, right.length];
  if (!n || !m || n * m > most) {
    put('was', left);
    put('is', right);
  } else {
    // How much the two have in common from each pair of places on.
    const common = new Uint32Array((n + 1) * (m + 1));
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        const at = i * (m + 1) + j;
        common[at] = left[i] === right[j] ? common[at + m + 2]! + 1 : Math.max(common[at + m + 1]!, common[at + 1]!);
      }
    }
    let [i, j] = [0, 0];
    while (i < n && j < m) {
      const at = i * (m + 1) + j;
      if (left[i] === right[j]) (put('same', [left[i]!]), i++, j++);
      else if (common[at + m + 1]! >= common[at + 1]!) put('was', [left[i++]!]);
      else put('is', [right[j++]!]);
    }
    put('was', left.slice(i));
    put('is', right.slice(j));
  }
  put('same', was.slice(a));
  return out;
}

/** A text in pieces that are compared: words, and what stands between them. */
const pieces = (text: string): string[] => text.match(/[\p{L}\p{M}\p{N}_]+|\s+|[^\p{L}\p{M}\p{N}_\s]/gu) ?? [];

export interface Words {
  side: Side;
  text: string;
}
/** The words of a text that went and those that came. One word between two that differ is not told apart from them: it would only be noise. */
export function words(was: string, is: string): Words[] {
  const raw = runs(pieces(was), pieces(is)).map((r) => ({ side: r.side, text: r.items.join('') }));
  const out: Words[] = [];
  for (let i = 0; i < raw.length; ) {
    if (raw[i]!.side === 'same') {
      out.push(raw[i++]!);
      continue;
    }
    let [gone, come] = ['', ''];
    for (; i < raw.length; i++) {
      const r = raw[i]!;
      if (r.side === 'was') gone += r.text;
      else if (r.side === 'is') come += r.text;
      else if (i < raw.length - 1 && /^[\s\p{P}]*$/u.test(r.text) && !r.text.includes('\n')) (gone += r.text), (come += r.text);
      else break;
    }
    if (gone) out.push({ side: 'was', text: gone });
    if (come) out.push({ side: 'is', text: come });
  }
  return out;
}

/** Which ones stand in another order: the fewest that have to move. Both hold the same ones. */
export function moved<T>(was: readonly T[], is: readonly T[]): T[] {
  const [a, b] = [new Set(was), new Set(is)];
  const there = runs(was.filter((x) => b.has(x)), is.filter((x) => a.has(x)));
  return there.filter((r) => r.side === 'is').flatMap((r) => r.items);
}
