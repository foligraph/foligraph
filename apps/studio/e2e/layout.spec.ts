/**
 * The Studio is a desktop workbench (ADR "Pages reflow and can be touched"): in a window 1024 × 768 CSS px, its
 * smallest, no main screen scrolls sideways; what needs room (the sheets, the tables) scrolls in its own panel.
 * Its targets are held to 24 × 24 CSS px by axe-core's target-size rule (accessibility.spec.ts).
 */
import { expect, test } from '@playwright/test';
import { layoutOf } from './checks';
import { openRepo, type Repo } from './harness';

let repo: Repo | undefined;
test.afterEach(async () => {
  await repo?.close();
  repo = undefined;
});

const SCREENS = ['/', '/?at=home&as=graph', '/?at=home&as=table', '/?see=all', '/?see=model', '/changes/', '/changes/review/?name=spring-campaign'];

test.describe('the Studio in a window 1024 × 768 CSS px', () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test('no main screen scrolls sideways', async ({ page }) => {
    const home = `{\n  "type": "Page",\n  "fields": { "title": "Spring sale at Acme", "summary": "Welcome to Acme." }\n}\n`;
    repo = await openRepo('acme-content', { branches: { 'change/spring-campaign': { 'content/home/meta.json': home } } });
    const u = new URL(repo.url);
    const sideways: Record<string, number> = {};
    for (const path of SCREENS) {
      await page.goto(`${u.origin}${path}${u.hash}`);
      await expect(page.getByRole('main')).toBeVisible();
      await page.waitForTimeout(500);
      sideways[path] = (await layoutOf(page)).sideways;
    }
    expect(sideways).toEqual(Object.fromEntries(SCREENS.map((p) => [p, 0])));
  });
});
