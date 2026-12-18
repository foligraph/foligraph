/**
 * The website on phones as approved (ADR "Pages reflow and can be touched"): each page, whole, on iPhone 15 and on
 * Pixel 7 as Playwright emulates them in Chrome, compared with the screenshot approved beside this file
 * (screens.spec.ts-snapshots/, one per page, phone and platform). A new look is approved by running
 * "npx playwright test -c apps/website --update-snapshots" and committing the screenshots in the same change.
 */
import { expect, test, type Page } from '@playwright/test';

const SHOT = { fullPage: true, animations: 'disabled', scale: 'css', caret: 'hide' } as const;

async function open(page: Page, path: string) {
  await page.goto(path);
  await page.evaluate(() => document.fonts.ready);
}

test.describe('the website on phones looks as approved', () => {
  test('the home page looks as approved', async ({ page }) => {
    await open(page, '/');
    await expect(page).toHaveScreenshot('home.png', SHOT);
  });

  test('the page of an address that does not exist looks as approved', async ({ page }) => {
    await open(page, '/no-such-page/');
    await expect(page).toHaveScreenshot('not-found.png', SHOT);
  });

  test('a block wider than the phone makes the home page differ from its approved screenshot', async ({ page }, testInfo) => {
    // Updating the screenshots would approve the broken page: this test only compares.
    test.skip(testInfo.config.updateSnapshots === 'all' || testInfo.config.updateSnapshots === 'changed', 'screenshots are being approved');
    await open(page, '/');
    await page.addStyleTag({ content: 'main > section:first-of-type { min-width: 600px }' });
    await expect(expect(page).toHaveScreenshot('home.png', { ...SHOT, timeout: 4_000 })).rejects.toThrow(/Screenshot comparison failed|pixels .* are different|Expected an image/);
  });
});
