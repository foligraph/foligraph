/**
 * The website on phones and in narrow windows (ADR "Pages reflow and can be touched"): no page scrolls sideways
 * in a window 320 CSS px wide (a 1280 px window at 400% zoom), on iPhone 15 and Pixel 7 as Playwright emulates
 * them, or on a 1280 px desktop, and every pointer target is at least 24 × 24 CSS px but where WCAG 2.5.8 allows less.
 */
import { devices, expect, test, type BrowserContextOptions } from '@playwright/test';
import { layoutOf } from './checks';
import { PAGES } from './pages';

const phone = (name: 'iPhone 15' | 'Pixel 7'): BrowserContextOptions => {
  const { defaultBrowserType: _engine, ...device } = devices[name];
  return device;
};
const VIEWPORTS: Record<string, BrowserContextOptions> = {
  '320 CSS px': { viewport: { width: 320, height: 640 } },
  'iPhone 15': phone('iPhone 15'),
  'Pixel 7': phone('Pixel 7'),
  '1280 px desktop': { viewport: { width: 1280, height: 800 } },
};

test.describe('the website on phones and in narrow windows', () => {
  for (const [name, options] of Object.entries(VIEWPORTS)) {
    test(`no page scrolls sideways at ${name}`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({ ...options, baseURL });
      const page = await context.newPage();
      const sideways: Record<string, number> = {};
      for (const path of PAGES) {
        await page.goto(path);
        sideways[path] = (await layoutOf(page)).sideways;
      }
      await context.close();
      expect(sideways).toEqual(Object.fromEntries(PAGES.map((p) => [p, 0])));
    });

    test(`every target of every page is at least 24 × 24 CSS px at ${name}`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({ ...options, baseURL });
      const page = await context.newPage();
      const small: string[] = [];
      for (const path of PAGES) {
        await page.goto(path);
        small.push(...(await layoutOf(page)).small.map((s) => `${path}: ${s}`));
      }
      await context.close();
      expect(small).toEqual([]);
    });
  }

  test('counts a 16 × 16 CSS px icon button beside another button as a small target', async ({ page }) => {
    await page.setContent(`<main style="padding: 40px">
      <button aria-label="Close" style="width: 16px; height: 16px; padding: 0; border: 0">×</button><button style="width: 80px; height: 32px">Save</button>
      <p>A <a href="#terms">link inside a sentence</a> is allowed to be smaller.</p>
    </main>`);
    const layout = await layoutOf(page);
    expect(layout.small).toEqual(['button "Close" 16×16']);
  });

  test('measures a block 500 CSS px wide in a window 320 CSS px wide as 180 px of sideways scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.setContent('<style>body { margin: 0 }</style><main><div style="width: 500px; height: 20px"></div></main>');
    expect((await layoutOf(page)).sideways).toBe(180);
  });
});
