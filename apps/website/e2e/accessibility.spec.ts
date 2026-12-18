/**
 * The website meets WCAG 2.2 level AA (ADR "Accessible under the European Accessibility Act"): axe-core with the
 * rules of WCAG 2.0, 2.1 and 2.2 at levels A and AA on each page, on a desktop and on a phone; any violation fails.
 */
import { devices, expect, test } from '@playwright/test';
import { wcagViolations } from './checks';
import { PAGES } from './pages';

const { defaultBrowserType: _engine, ...pixel } = devices['Pixel 7'];

test.describe('the website meets WCAG 2.2 level AA', () => {
  for (const path of PAGES) {
    test(`axe-core finds no violation on ${path} on a 1280 px desktop`, async ({ page }) => {
      await page.goto(path);
      expect(await wcagViolations(page)).toEqual([]);
    });

    test(`axe-core finds no violation on ${path} on Pixel 7`, async ({ browser, baseURL }) => {
      const context = await browser.newContext({ ...pixel, baseURL });
      const page = await context.newPage();
      await page.goto(path);
      const found = await wcagViolations(page);
      await context.close();
      expect(found).toEqual([]);
    });
  }

  test('names the rule and the element of an image button without an accessible name', async ({ page }) => {
    await page.goto('/');
    await page.evaluate(() => {
      const button = document.createElement('button');
      button.id = 'share';
      button.innerHTML = '<img src="/icon.svg" alt="">';
      document.querySelector('main')!.prepend(button);
    });
    const found = await wcagViolations(page);
    expect(found).toContainEqual(expect.stringMatching(/^button-name \(critical\): #share: /));
  });
});
