import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import type { ReactNode } from 'react';
import './site.css';

/** The fonts of the brand, kept in the build: the website asks no other server for anything. */
const text = localFont({ src: '../node_modules/@fontsource-variable/schibsted-grotesk/files/schibsted-grotesk-latin-wght-normal.woff2', weight: '400 900', variable: '--font-text', display: 'swap' });
const display = localFont({ src: '../node_modules/@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-latin-wght-normal.woff2', weight: '200 800', variable: '--font-display', display: 'swap' });

const description =
  'Foligraph is an open-source headless CMS that keeps content as a graph in git. Editors work on branches, reviews approve, the pipeline builds read-only views, and apps read them with a 1.4 kB client.';

export const metadata: Metadata = {
  metadataBase: new URL('https://foligraph.com'),
  title: 'Foligraph: content as a graph, kept in git',
  description,
  openGraph: { title: 'Foligraph', description, url: 'https://foligraph.com', siteName: 'Foligraph', images: ['/foligraph-mark-512.png'], type: 'website' },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: '#1b343e',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${text.variable} ${display.variable}`}>
      <body>{children}</body>
    </html>
  );
}
