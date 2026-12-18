/**
 * The Studio names the version it was built as (ADR "Semantic versions"): next.config.mjs puts the version of
 * apps/studio/package.json, the one the Foligraph packages are released under, into every page it exports.
 */
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openRepo, readJson, type Repo } from './harness';

const VERSION = readJson(new URL('../package.json', import.meta.url).pathname).version as string;

let repo: Repo | undefined;
test.afterEach(async () => {
  await repo?.close();
  repo = undefined;
});

test.describe('the running Studio names its build', () => {
  test('shows the version it was built as in its generator tag and on the page', async ({ page }) => {
    repo = await openRepo('acme-content');
    await page.goto(repo.url);
    await expect(page.getByRole('tree', { name: 'Content' })).toBeVisible();
    await expect(page.locator('meta[name="generator"]')).toHaveAttribute('content', `Foligraph Studio ${VERSION}`);
    await expect(page.locator('html')).toHaveAttribute('data-version', VERSION);
    const released = readFileSync(new URL('../../../.release-please-manifest.json', import.meta.url), 'utf8');
    expect(JSON.parse(released)['apps/studio']).toBe(VERSION);
    await page.close();
  });
});
