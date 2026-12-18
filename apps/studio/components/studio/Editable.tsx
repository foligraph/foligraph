'use client';
/**
 * Text edited where it stands: click it and type. Leaving it (or Enter, in a
 * single line) keeps the edit; Escape puts the text back. When the edit is
 * not made, the old text returns.
 */
import { useEffect, useRef, type CSSProperties, type JSX } from 'react';

type Tag = 'span' | 'div' | 'p' | 'h2' | 'h3';

/**
 * The text an edit keeps: a browser writes the spaces typed in a row as no-break spaces (U+00A0), which become
 * plain spaces; one line also folds every run of white space, line breaks included, into one space.
 */
export function editedText(typed: string, multiline?: boolean): string {
  return (multiline ? typed.replace(/\u00a0/g, ' ') : typed.replace(/\s+/g, ' ')).trim();
}

export function Editable({
  value,
  label,
  onSave,
  as: As = 'span',
  multiline,
  className,
  autoFocus,
  placeholder = label,
  readOnly,
  style,
}: {
  value: string;
  /** What it is, for a screen reader; shown while it is empty. */
  label: string;
  onSave: (text: string) => Promise<unknown> | unknown;
  as?: Tag;
  multiline?: boolean;
  className?: string;
  /** Takes the focus with everything selected when it appears: the name of something new. */
  autoFocus?: boolean;
  placeholder?: string;
  readOnly?: boolean;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLElement>(null);
  const shown = useRef(value);

  useEffect(() => {
    const el = ref.current;
    if (!el || (document.activeElement === el && el.textContent !== shown.current)) return;
    if (el.textContent !== value) el.textContent = value;
    shown.current = value;
  }, [value]);

  useEffect(() => {
    const el = ref.current;
    if (!autoFocus || !el) return;
    el.focus();
    getSelection()?.selectAllChildren(el);
  }, [autoFocus]);

  const save = async () => {
    const el = ref.current;
    if (!el) return;
    const text = editedText(el.innerText, multiline);
    if (text === value.trim()) {
      el.textContent = value;
      return;
    }
    shown.current = text;
    const ok = await onSave(text);
    if (ok === false && ref.current) {
      ref.current.textContent = value;
      shown.current = value;
    }
  };

  const props = {
    ref,
    className: `ed${className ? ` ${className}` : ''}`,
    style,
    'data-ph': placeholder,
    ...(readOnly
      ? {}
      : {
          contentEditable: 'plaintext-only' as const,
          suppressContentEditableWarning: true,
          role: 'textbox',
          'aria-label': label,
          'aria-multiline': multiline || undefined,
          spellCheck: false,
          tabIndex: 0,
          onBlur: () => void save(),
          onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
            e.stopPropagation();
            if (e.key === 'Escape') {
              e.currentTarget.textContent = value;
              e.currentTarget.blur();
            } else if (e.key === 'Enter' && (!multiline || e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              e.currentTarget.blur();
            }
          },
          onClick: (e: React.MouseEvent) => e.preventDefault(),
        }),
  } as unknown as JSX.IntrinsicElements['span'];
  return <As {...(props as object)} />;
}
