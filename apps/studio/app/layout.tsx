import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import './globals.css';
import './studio.css';
import { Providers } from './providers';

/** Kept in the build: the Studio asks no other server for anything. */
const latin = localFont({ src: '../node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2', weight: '400 900', variable: '--font-latin', display: 'swap', adjustFontFallback: false });
const latinExt = localFont({ src: '../node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-ext-wght-normal.woff2', weight: '400 900', variable: '--font-latin-ext', display: 'swap', preload: false, adjustFontFallback: false });
const display = localFont({ src: '../node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2', weight: '200 800', variable: '--font-display', display: 'swap', adjustFontFallback: false });
const displayExt = localFont({ src: '../node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-ext-wght-normal.woff2', weight: '200 800', variable: '--font-display-ext', display: 'swap', preload: false, adjustFontFallback: false });

/**
 * Light or dark as it was chosen in the Studio, put on before the first paint. Without a choice the computer decides.
 * Before that, what the Studio kept under its working name ("cms-studio…") is kept under its name now.
 */
const THEME = `try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k&&k.startsWith('cms-studio')){const n='foligraph-studio'+k.slice(10);if(localStorage.getItem(n)===null)localStorage.setItem(n,localStorage.getItem(k))}}}catch{}try{const t=localStorage.getItem('foligraph-studio-theme');if(t==='light'||t==='dark')document.documentElement.dataset.theme=t}catch{}`;

/** The version and commit the Studio was built as (next.config.mjs). */
const VERSION = process.env.NEXT_PUBLIC_FOLIGRAPH_VERSION ?? '';
const COMMIT = process.env.NEXT_PUBLIC_FOLIGRAPH_COMMIT ?? '';

export const metadata: Metadata = {
  title: 'Foligraph Studio',
  generator: `Foligraph Studio ${VERSION}`,
  description: 'Edit the content, its model and its views in a git repository.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  colorScheme: 'light dark',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${latin.variable} ${latinExt.variable} ${display.variable} ${displayExt.variable}`}
      data-version={VERSION}
      data-commit={COMMIT}
      suppressHydrationWarning
    >
      <body>
        <script dangerouslySetInnerHTML={{ __html: THEME }} />
        <a href="#main" className="skip-link">
          Skip to content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
