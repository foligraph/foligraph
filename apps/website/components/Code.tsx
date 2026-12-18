import type { ReactNode } from 'react';

/** Words of TypeScript and of the shell that are coloured as keywords. */
const KEYWORDS = new Set(['import', 'from', 'const', 'await', 'type', 'export', 'new', 'return', 'npx', 'pnpm', 'git', 'foligraph']);
const TOKENS = /(\/\/[^\n]*|#[^\n]*)|("(?:[^"\\]|\\.)*"(?=\s*:))|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`)|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_$][\w$]*)\b/g;

/** A piece of code, coloured by a few plain rules: comments, keys, strings, numbers and keywords. */
export function Code({ children, title, lang = 'json' }: { children: string; title?: string; lang?: 'json' | 'ts' | 'sh' }) {
  const parts: ReactNode[] = [];
  let last = 0;
  const source = children.replace(/^\n/, '').replace(/\s+$/, '');
  for (const m of source.matchAll(TOKENS)) {
    const at = m.index ?? 0;
    if (at > last) parts.push(source.slice(last, at));
    const [whole, comment, key, str, num, word] = m;
    // A "#" is a comment only in the shell; elsewhere it is part of the text.
    if (comment && (lang === 'sh' || comment.startsWith('//'))) parts.push(<span key={at} className="c-com">{comment}</span>);
    else if (key) parts.push(<span key={at} className="c-key">{key}</span>);
    else if (str) parts.push(<span key={at} className="c-str">{str}</span>);
    else if (num) parts.push(<span key={at} className="c-num">{num}</span>);
    else if (word && KEYWORDS.has(word) && lang !== 'json') parts.push(<span key={at} className="c-kw">{word}</span>);
    else parts.push(whole);
    last = at + whole.length;
  }
  parts.push(source.slice(last));
  return (
    <figure className="code">
      {title && <figcaption>{title}</figcaption>}
      {/* It may scroll sideways on a phone: focusable, so that the keyboard scrolls it too (WCAG 2.1.1). */}
      <pre tabIndex={0}>
        <code>{parts}</code>
      </pre>
    </figure>
  );
}
