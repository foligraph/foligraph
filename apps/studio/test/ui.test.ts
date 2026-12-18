import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EmptyState, Icon, type IconName } from '../components/Icon';

const css = (name: string) => readFileSync(fileURLToPath(new URL(`../app/${name}`, import.meta.url)), 'utf8');

describe('Studio visual system', () => {
  it('uses only the design tokens the stylesheet defines', () => {
    const globals = css('globals.css');
    const root = globals.slice(globals.indexOf(':root {'), globals.indexOf('}', globals.indexOf(':root {')));
    const defined = new Set([...root.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1]));
    // Set elsewhere: a type's hue, how wide the parts are, how far a graph is and how large its discs are inline, the gaps beside them by the frame, the colours of a sign by what it says, the fonts by next/font.
    for (const local of ['--h', '--k', '--r', '--sw', '--rw', '--bh', '--gs', '--gr', '--gb', '--s', '--s-soft', '--font-latin', '--font-latin-ext', '--font-display', '--font-display-ext']) defined.add(local);
    const used = new Set([...(globals + css('studio.css')).matchAll(/var\((--[\w-]+)/g)].map((m) => m[1]!));
    const missing = [...used].filter((v) => !defined.has(v));
    expect(missing).toEqual([]);
    expect(defined.has('--accent') && defined.has('--radius') && defined.has('--shadow')).toBe(true);
  });

  it('gives every colour a value for a dark screen', () => {
    const globals = css('globals.css');
    const root = globals.slice(globals.indexOf(':root {'), globals.indexOf('}', globals.indexOf(':root {')));
    const colours = [...root.matchAll(/(--[\w-]+):\s*([^;]+);/g)].filter(([, , v]) => /#[0-9a-f]{3,8}\b|\b(?:rgb|hsl|oklch)a?\(/i.test(v!));
    expect(colours.length).toBeGreaterThan(10);
    // What is chosen is the same yellow on both, with the same ink on it.
    expect(colours.filter(([, name, v]) => !v!.includes('light-dark(') && !['--mark', '--mark-ink'].includes(name!)).map(([, name]) => name)).toEqual([]);
    expect(globals).toMatch(/color-scheme:\s*light dark/);
  });

  it('draws every icon of the set as a decorative line icon', () => {
    for (const name of ['content', 'metamodel', 'views', 'changes', 'plus', 'trash', 'checkCircle', 'alert', 'branch', 'send'] as IconName[]) {
      const svg = renderToStaticMarkup(createElement(Icon, { name }));
      expect(svg).toMatch(/^<svg[^>]*class="icon"/);
      expect(svg).toContain('aria-hidden="true"');
      expect(svg).toMatch(/<path d="M/);
    }
  });

  it('says why a panel is empty and offers the next step', () => {
    const html = renderToStaticMarkup(
      createElement(EmptyState, { icon: 'send', title: 'No change picked', action: createElement('a', { href: '/changes/' }, 'Go to Changes') }, 'Open the review request of a change from the Changes list.'),
    );
    expect(html).toContain('class="empty-state"');
    expect(html).toContain('No change picked');
    expect(html).toContain('Open the review request of a change');
    expect(html).toMatch(/class="empty-action"><a href="\/changes\/">Go to Changes<\/a>/);
  });
});
