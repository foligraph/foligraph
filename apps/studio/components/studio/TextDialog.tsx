'use client';
/** A long text on its own: what is written on the left, how it reads on the right. */
import { useMemo, useState } from 'react';
import { renderMarkdown } from '@/lib/markdown';
import { Dialog } from '../Dialog';

export function TextDialog({ title, value, onSave, onClose }: { title: string; value: string; onSave: (text: string) => unknown; onClose: () => void }) {
  const [text, setText] = useState(value);
  const html = useMemo(() => renderMarkdown(text), [text]);
  const done = () => {
    if (text.trim() !== value.trim()) void onSave(text);
    onClose();
  };
  return (
    <Dialog
      open
      title={title}
      onClose={done}
      className="write"
      footer={
        <button type="button" className="btn primary" onClick={done}>
          Done
        </button>
      }
    >
      <div className="write-cols">
        <textarea value={text} onChange={(e) => setText(e.target.value)} aria-label="Text, in Markdown" spellCheck data-autofocus />
        {/* renderMarkdown takes out everything that runs or loads. */}
        <div className="prose" aria-label="Preview" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </Dialog>
  );
}
