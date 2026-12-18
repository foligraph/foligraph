/**
 * The Studio meets WCAG 2.2 level AA (ADR "Accessible under the European Accessibility Act"): axe-core with the
 * rules of WCAG 2.0, 2.1 and 2.2 at levels A and AA on each main screen in the state that matters, served by the
 * real helper on a working copy of acme-content with a change "spring-campaign"; any violation fails.
 */
import { expect, test, type Page } from '@playwright/test';
import { wcagViolations } from './checks';
import { openRepo, type Repo } from './harness';

let repo: Repo | undefined;
test.afterEach(async () => {
  await repo?.close();
  repo = undefined;
});

const home = (title: string) => `{\n  "type": "Page",\n  "fields": { "title": "${title}", "summary": "Welcome to Acme." }\n}\n`;
const at = (r: Repo, path: string) => {
  const u = new URL(r.url);
  return `${u.origin}${path}${u.hash}`;
};

/** A main screen of the Studio in a state: how to get there, and what shows that it is there. */
const STATES: { name: string; open: (page: Page, r: Repo) => Promise<void> }[] = [
  {
    name: 'the content of the working copy, nested',
    open: async (page, r) => {
      await page.goto(r.url);
      await expect(page.getByRole('tree', { name: 'Nested' }).getByRole('treeitem', { name: /^About us, Page/ })).toBeVisible();
    },
  },
  {
    name: 'the content as a graph',
    open: async (page, r) => {
      await page.goto(at(r, '/?at=home&as=graph'));
      await expect(page.getByRole('tree', { name: 'Content' }).getByRole('treeitem', { name: 'Acme', exact: true })).toBeVisible();
    },
  },
  {
    name: 'the content as a table',
    open: async (page, r) => {
      await page.goto(at(r, '/?at=home&as=table'));
      await expect(page.getByRole('main').getByRole('table')).toBeVisible();
    },
  },
  {
    name: 'the views',
    open: async (page, r) => {
      await page.goto(at(r, '/?see=all'));
      await expect(page.getByRole('main')).toContainText('Everything');
    },
  },
  {
    name: 'the model',
    open: async (page, r) => {
      await page.goto(at(r, '/?see=model'));
      await expect(page.getByRole('main')).toContainText('Article');
    },
  },
  {
    name: 'the model in the smallest window, 1024 × 768 CSS px',
    open: async (page, r) => {
      await page.setViewportSize({ width: 1024, height: 768 });
      await page.goto(at(r, '/?see=model'));
      await expect(page.getByRole('main')).toContainText('Article');
    },
  },
  {
    name: 'a search for anything that finds nothing',
    open: async (page, r) => {
      await page.goto(r.url);
      await page.getByRole('banner').getByRole('button', { name: /Find or do anything/ }).click();
      await page.getByRole('combobox').fill('zzqqxx');
      await expect(page.getByRole('listbox')).toBeVisible();
    },
  },
  {
    name: 'the dialog that starts a change',
    open: async (page, r) => {
      await page.goto(r.url);
      await page.getByRole('banner').getByRole('button', { name: 'Start a change', exact: true }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
    },
  },
  {
    name: 'the search for anything',
    open: async (page, r) => {
      await page.goto(r.url);
      await page.getByRole('banner').getByRole('button', { name: /Find or do anything/ }).click();
      await expect(page.getByRole('combobox')).toBeFocused();
    },
  },
  {
    name: 'the changes',
    open: async (page, r) => {
      await page.goto(at(r, '/changes/'));
      await expect(page.getByRole('main').getByRole('row', { name: /spring-campaign/ })).toBeVisible();
    },
  },
  {
    name: 'the review request of a change',
    open: async (page, r) => {
      await page.goto(at(r, '/changes/review/?name=spring-campaign'));
      await expect(page.getByRole('button', { name: 'Send for review' }).last()).toBeVisible();
    },
  },
  {
    name: 'the conflicts of a change that merges cleanly',
    open: async (page, r) => {
      await page.goto(at(r, '/changes/conflicts/?name=spring-campaign'));
      await expect(page.getByRole('main')).toContainText('No conflicts');
    },
  },
];

test.describe('the Studio meets WCAG 2.2 level AA', () => {
  for (const state of STATES) {
    test(`axe-core finds no violation in ${state.name}`, async ({ page }) => {
      repo = await openRepo('acme-content', { branches: { 'change/spring-campaign': { 'content/home/meta.json': home('Spring sale at Acme') } } });
      await state.open(page, repo);
      await page.evaluate(() => document.fonts.ready);
      expect(await wcagViolations(page)).toEqual([]);
    });
  }
});
