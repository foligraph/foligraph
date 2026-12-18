/**
 * The Studio's main journey with the keyboard alone (ADR "Accessible under the European Accessibility Act"):
 * start a change, rename an entry, send the change for review. Each control is reached with Tab within 200
 * presses (none: a missing tabindex, or focus caught in a trap), shows a focus indicator (an outline or a box
 * shadow) and is not hidden under anything drawn over it (WCAG 2.1.1, 2.1.2, 2.4.7, 2.4.11).
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { fieldAt, openRepo, type Repo } from './harness';

let repo: Repo | undefined;
test.afterEach(async () => {
  await repo?.close();
  repo = undefined;
});

const MAX_TABS = 200;

/** Presses Tab until `target` has focus; false when it is not reached within MAX_TABS presses. */
async function tabTo(page: Page, target: Locator): Promise<boolean> {
  for (let i = 0; i <= MAX_TABS; i++) {
    if (await target.evaluate((el) => el === document.activeElement || el.contains(document.activeElement)).catch(() => false)) return true;
    await page.keyboard.press('Tab');
  }
  return false;
}

/** Whether the focused control shows a focus indicator, and whether something drawn over it hides it entirely. */
const focusState = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const style = getComputedStyle(el);
    const indicated = (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) || style.boxShadow !== 'none';
    const r = el.getBoundingClientRect();
    const hits = [[0.5, 0.5], [0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]].map(([x, y]) => document.elementFromPoint(r.left + r.width * x!, r.top + r.height * y!));
    return { indicated, hidden: hits.every((hit) => !hit || !(hit === el || el.contains(hit))) };
  });

test.describe('the Studio with the keyboard alone', () => {
  test('starts a change, renames "Acme" and sends the change for review, with every focused control visible', async ({ page }) => {
    repo = await openRepo('acme-content');
    await page.goto(repo.url);
    const banner = page.getByRole('banner');
    await expect(banner.getByRole('button', { name: 'Start a change', exact: true })).toBeVisible();
    const unreachable: string[] = [];
    const invisible: string[] = [];
    const hidden: string[] = [];
    /** Tabs to a control and checks its focus; false when it was not reached. */
    const reach = async (name: string, target: Locator) => {
      if (!(await tabTo(page, target))) {
        unreachable.push(name);
        return false;
      }
      const focus = await focusState(page);
      if (!focus.indicated) invisible.push(name);
      if (focus.hidden) hidden.push(name);
      return true;
    };

    // Start a change.
    if (await reach('Start a change', banner.getByRole('button', { name: 'Start a change', exact: true }))) await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog');
    if (await reach('the name of the change', dialog.getByRole('textbox').first())) await page.keyboard.type('spring-campaign');
    if (await reach('Start change', dialog.getByRole('button', { name: 'Start change' }))) await page.keyboard.press('Enter');
    await expect(banner).toContainText('spring campaign', { ignoreCase: true });

    // Rename the entry chosen, "Acme".
    const name = page.getByRole('complementary', { name: 'Details' }).getByRole('textbox', { name: 'Name' });
    await expect(name).toHaveText('Acme');
    if (await reach('the name of "Acme"', name)) {
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type('Spring sale at Acme');
      await page.keyboard.press('Tab');
    }
    await expect(banner).toContainText('1 edit, saved');

    // Send it for review: what will be reviewed, then the review request.
    if (await reach('Send for review', banner.getByRole('button', { name: 'Send for review' }))) await page.keyboard.press('Enter');
    if (await reach('Go on', page.getByRole('button', { name: 'Go on' }))) await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/changes\/review\//);
    if (await reach('Send for review, on the review request', page.getByRole('main').getByRole('button', { name: 'Send for review' }).last())) await page.keyboard.press('Enter');

    expect.soft(unreachable, 'not reached with Tab: a missing tabindex, or focus caught in a trap').toEqual([]);
    expect.soft(invisible, 'focused without a visible indicator').toEqual([]);
    expect.soft(hidden, 'focused under something drawn over it').toEqual([]);
    await expect.poll(() => [...repo!.rrs.values()].map((p) => `${p.head} ${p.state}`)).toEqual(['change/spring-campaign open']);
    expect(fieldAt(repo, 'change/spring-campaign', 'home', 'title')).toBe('Spring sale at Acme');
  });
});
