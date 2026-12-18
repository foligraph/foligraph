'use client';
/**
 * Toasts (commits, saves) and error banners (git hosting errors verbatim).
 * Both are fixed-position overlays: they never push the page's content.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { errorText } from './helper';
import { Icon } from '@/components/Icon';

export interface Notice {
  id: number;
  kind: 'success' | 'error';
  text: string;
  detail?: string;
}

interface Notices {
  notify(kind: Notice['kind'], text: string, detail?: string): void;
  fail(e: unknown, prefix?: string): void;
}

const Ctx = createContext<Notices>({ notify() {}, fail() {} });
export const useNotices = () => useContext(Ctx);

let seq = 0;

export function NoticesProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Notice[]>([]);
  const [banner, setBanner] = useState<Notice | null>(null);

  const notify = useCallback((kind: Notice['kind'], text: string, detail?: string) => {
    const n: Notice = detail === undefined ? { id: ++seq, kind, text } : { id: ++seq, kind, text, detail };
    if (kind === 'error') {
      setBanner(n);
    } else {
      setToasts((t) => [...t.slice(-2), n]);
      setTimeout(() => setToasts((t) => t.filter((x) => x.id !== n.id)), 6000);
    }
  }, []);

  const fail = useCallback(
    (e: unknown, prefix?: string) => {
      const { text, detail } = errorText(e);
      notify('error', prefix ? `${prefix}: ${text}` : text, detail);
    },
    [notify],
  );

  const value = useMemo(() => ({ notify, fail }), [notify, fail]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="banner-slot" role="alert" aria-live="assertive">
        {banner && (
          <div className="banner">
            <Icon name="alert" size={18} />
            <div className="banner-text">
              <strong>{banner.text}</strong>
              {banner.detail && <pre className="banner-detail">{banner.detail}</pre>}
            </div>
            <button type="button" className="btn small ghost icon" onClick={() => setBanner(null)} aria-label="Dismiss error" title="Dismiss">
              <Icon name="x" />
            </button>
          </div>
        )}
      </div>
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast">
            <Icon name="checkCircle" />
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}
