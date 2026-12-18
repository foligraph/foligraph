/**
 * The Studio's empty views explain themselves (ADR "Usability held to ISO 9241-110 and Nielsen's heuristics"):
 * each view that has nothing to show says why in at least three words besides its headings, and offers the next
 * step as a link or button in its main content (a search: the field, with what to do next).
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { openRepo, type Repo } from './harness';

let repo: Repo | undefined;
test.afterEach(async () => {
  await repo?.close();
  repo = undefined;
});

const at = (r: Repo, path: string) => {
  const u = new URL(r.url);
  return `${u.origin}${path}${u.hash}`;
};

/** The words a view shows besides its headings and table headers, and the links and buttons it offers, outside navigation. */
async function emptyView(view: Locator) {
  return view.evaluate((root) => {
    const skip = 'h1, h2, h3, h4, h5, h6, [role="heading"], th, [role="columnheader"], nav, script, style, [aria-hidden="true"]';
    const words: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      const parent = text.parentElement;
      if (!parent || parent.closest(skip) || !parent.checkVisibility()) continue;
      words.push(...(text.textContent ?? '').split(/\s+/).filter((w) => /\p{L}/u.test(w)));
    }
    const actions = [...root.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([type=hidden])')].filter((x) => !x.closest('nav') && x.checkVisibility());
    return { words: words.length, actions: actions.map((a) => (a.textContent ?? a.getAttribute('aria-label') ?? '').trim()) };
  });
}

async function expectExplained(view: Locator) {
  const found = await emptyView(view);
  expect(found.words, 'words that say why it is empty').toBeGreaterThanOrEqual(3);
  expect(found.actions.length, 'links or buttons for the next step').toBeGreaterThan(0);
}

const emptyState = (page: Page) => page.getByRole('main').locator('.empty-state');

test.describe('the Studio\'s empty views say why and offer the next step', () => {
  test('a working copy with no changes yet says so and offers to start one', async ({ page }) => {
    repo = await openRepo('acme-content');
    await page.goto(at(repo, '/changes/'));
    const view = emptyState(page);
    await expect(view).toContainText('No changes yet');
    await expect(view).toContainText('Start one to edit content on its own branch.');
    await expectExplained(view);
    await view.getByRole('button', { name: 'Start a change' }).click();
    await expect(page.getByRole('dialog', { name: 'Start a Change' })).toBeVisible();
  });

  test('the review request screen with no change picked says so and leads to the changes', async ({ page }) => {
    repo = await openRepo('acme-content');
    await page.goto(at(repo, '/changes/review/'));
    const view = emptyState(page);
    await expect(view).toContainText('No change picked');
    await expect(view).toContainText('Open the review request of a change from the Changes list.');
    await expectExplained(view);
    await view.getByRole('link', { name: 'Go to Changes' }).click();
    await expect(page).toHaveURL(/\/changes\/(#|$)/);
  });

  test('the conflicts screen with no change picked says so and leads to the changes', async ({ page }) => {
    repo = await openRepo('acme-content');
    await page.goto(at(repo, '/changes/conflicts/'));
    const view = emptyState(page);
    await expect(view).toContainText('No change picked');
    await expectExplained(view);
    await view.getByRole('link', { name: 'Go to Changes' }).click();
    await expect(page).toHaveURL(/\/changes\/(#|$)/);
  });

  test('a change that merges cleanly says it has no conflicts and leads back to its review request', async ({ page }) => {
    const home = `{\n  "type": "Page",\n  "fields": { "title": "Spring sale at Acme", "summary": "Welcome to Acme." }\n}\n`;
    repo = await openRepo('acme-content', { branches: { 'change/spring-campaign': { 'content/home/meta.json': home } } });
    await page.goto(at(repo, '/changes/conflicts/?name=spring-campaign'));
    const main = page.getByRole('main');
    await expect(emptyState(page)).toContainText('No conflicts');
    await expect(emptyState(page)).toContainText('The change merges cleanly with main.');
    await expectExplained(main);
    await main.getByRole('link', { name: 'Back to review' }).click();
    await expect(page).toHaveURL(/\/changes\/review\/\?name=spring-campaign/);
  });

  test('a search that finds nothing says so and offers to make it new', async ({ page }) => {
    repo = await openRepo('acme-content');
    await page.goto(repo.url);
    await page.getByRole('banner').getByRole('button', { name: /Find or do anything/ }).click();
    const search = page.getByRole('combobox');
    await search.fill('zzqqxx');
    await expect(page.getByRole('status').filter({ hasText: 'zzqqxx' })).toHaveText('Nothing is called “zzqqxx” yet: make it new, or try another word.');
    await expect(page.getByRole('listbox').getByRole('option')).toHaveText(['Add “zzqqxx” to Acme…']);
    await expect(search).toBeFocused();
  });
});
