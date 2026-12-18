/**
 * The Studio end to end: its build served by the real Studio helper on a git working copy of a fixture,
 * with an in-memory GitHub for the review requests (e2e/harness.ts).
 */
import { expect, test, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FIXTURES, fieldAt, git, openRepo, type FakeRr, type Repo } from './harness';

const FIXTURE_ACME = join(FIXTURES, 'acme-content');

let repo: Repo | undefined;
test.afterEach(async () => {
  await repo?.close();
  repo = undefined;
});

const home = (title: string) => `{\n  "type": "Page",\n  "fields": { "title": "${title}", "summary": "Welcome to Acme." }\n}\n`;
/** A screen of the Studio, with the session token in the fragment. */
const at = (r: Repo, path: string) => {
  const u = new URL(r.url);
  return `${u.origin}${path}${u.hash}`;
};
const details = (page: Page) => page.getByRole('complementary', { name: 'Details' });

async function startChange(page: Page, name: string) {
  await page.getByRole('banner').getByRole('button', { name: 'Start a change', exact: true }).click();
  await page.getByRole('dialog').getByRole('textbox').first().fill(name);
  await page.getByRole('dialog').getByRole('button').last().click();
  await expect(page.getByRole('banner')).toContainText(name.replace(/-/g, ' '), { ignoreCase: true });
}

/** Renames an entry chosen in the list at the left (a name) or in the nested view (a pattern). */
async function rename(page: Page, entry: string | RegExp, to: string) {
  const item =
    typeof entry === 'string'
      ? page.getByRole('tree', { name: 'Content' }).getByRole('treeitem', { name: entry, exact: true })
      : page.getByRole('tree', { name: 'Nested' }).getByRole('treeitem', { name: entry });
  await item.first().click();
  const name = details(page).getByRole('textbox', { name: 'Name' });
  await expect(name).toHaveText(typeof entry === 'string' ? entry : /./);
  await name.fill(to);
  await page.keyboard.press('Tab');
}

test.describe('the Studio on a working copy', () => {
  test('shows the content tree read from the folders of the working copy', async ({ page }) => {
    repo = await openRepo('acme-content');
    await page.goto(repo.url);
    await expect(page.getByRole('tree', { name: 'Content' }).getByRole('treeitem', { name: 'Acme', exact: true })).toBeVisible();
    const tree = page.getByRole('tree', { name: 'Nested' });
    for (const name of [/^About us, Page/, /^Team, Page/, /^Blog, Page/, /^Spring sale, Article/, /^New rockets, Article/, /^Authors, Page/, /^Jane Doe, Author/]) await expect(tree.getByRole('treeitem', { name })).toBeVisible();
    await expect(page.getByRole('contentinfo')).toContainText('8 entries');
  });

  test('writes an edit of "home" into content/home/meta.json and commits it on the change through the helper', async ({ page }) => {
    repo = await openRepo('acme-content');
    await page.goto(repo.url);
    await startChange(page, 'spring-campaign');
    await rename(page, 'Acme', 'Spring sale at Acme');
    await expect(page.getByRole('banner')).toContainText('1 edit, saved');
    await expect.poll(() => fieldAt(repo!, 'change/spring-campaign', 'home', 'title')).toBe('Spring sale at Acme');
    expect(JSON.parse(readFileSync(join(repo.work, 'content/home/meta.json'), 'utf8')).fields.title).toBe('Spring sale at Acme');
    expect(fieldAt(repo, 'main', 'home', 'title')).toBe('Acme');
  });

  test('keeps the edits of three entries as commits on one change', async ({ page }) => {
    repo = await openRepo('acme-content');
    await page.goto(repo.url);
    await startChange(page, 'spring-campaign');
    await rename(page, 'Acme', 'Spring at Acme');
    await expect(page.getByRole('banner')).toContainText('1 edit, saved');
    await rename(page, 'About us', 'About Acme');
    await expect(page.getByRole('banner')).toContainText('2 edits, saved');
    await rename(page, /^Spring sale, Article/, 'Spring is here');
    await expect(page.getByRole('banner')).toContainText('3 edits, saved');
    await expect.poll(() => repo!.log('change/spring-campaign').length).toBe(4);
    expect(fieldAt(repo, 'change/spring-campaign', 'home', 'title')).toBe('Spring at Acme');
    expect(fieldAt(repo, 'change/spring-campaign', 'home/about', 'title')).toBe('About Acme');
    expect(fieldAt(repo, 'change/spring-campaign', 'home/blog/post-1', 'title')).toBe('Spring is here');
    expect(repo.log('main')).toEqual(['Initial content']);
  });

  test('on main, the first edit asks for the name of a change and is made on it', async ({ page }) => {
    repo = await openRepo('casino');
    await page.goto(repo.url);
    await expect(page.getByRole('banner')).toContainText('Published version');
    await rename(page, /^Lobby, Page/, 'Grand lobby');
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Your first edit: Renamed Lobby to Grand lobby');
    await dialog.getByRole('textbox').fill('First look');
    await dialog.getByRole('button', { name: 'Start and make the edit' }).click();
    await expect.poll(() => repo!.log('change/first-look')).toEqual(['Renamed Lobby to Grand lobby', 'Initial content']);
    expect(fieldAt(repo, 'change/first-look', 'casino/pages/lobby', 'title')).toBe('Grand lobby');
    expect(fieldAt(repo, 'main', 'casino/pages/lobby', 'title')).toBe('Lobby');
  });

  test('saves an edit without a button: "1 edit, saved", a commit named after it, and the main button sends the change for review', async ({ page }) => {
    repo = await openRepo('casino');
    await page.goto(repo.url);
    await startChange(page, 'spring');
    await expect(page.getByRole('banner')).toContainText('no edits yet');
    await rename(page, /^Lobby, Page/, 'Spring lobby');
    const bar = page.getByRole('banner');
    await expect(bar).toContainText('1 edit, saved');
    await expect.poll(() => repo!.log('change/spring')[0]).toBe('Renamed Lobby to Spring lobby');
    await expect(bar.getByRole('button', { name: 'Send for review' })).toBeVisible();
    await expect(bar.getByRole('button', { name: /^Save$|Commit/ })).toHaveCount(0);
  });

  test('creates the entry "news" of the type Page under "home" as a folder with index.md and meta.json', async ({ page }) => {
    repo = await openRepo('acme-content');
    await page.goto(repo.url);
    await startChange(page, 'spring-campaign');
    await page.getByRole('button', { name: 'Add to Acme', exact: true }).click();
    await page.getByRole('dialog').getByRole('option', { name: 'New page' }).first().click();
    const name = details(page).getByRole('textbox', { name: 'Name' });
    await expect(name).toHaveText('New page');
    await name.fill('News');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('tree', { name: 'Content' }).getByRole('treeitem', { name: 'News', exact: true })).toBeVisible();
    // Its folder, the address apps read it by: "news".
    await details(page).getByRole('button', { name: 'new-page' }).click();
    await page.getByRole('textbox', { name: 'Folder name' }).fill('news');
    await page.getByRole('button', { name: 'Rename', exact: true }).click();
    await expect.poll(() => existsSync(join(repo!.work, 'content/home/news/meta.json'))).toBe(true);
    expect(existsSync(join(repo.work, 'content/home/news/index.md'))).toBe(true);
    expect(JSON.parse(readFileSync(join(repo.work, 'content/home/news/meta.json'), 'utf8')).type).toBe('Page');
    await expect.poll(() => repo!.show('change/spring-campaign', 'content/home/news/meta.json') ?? '').toMatch(/"type": "Page"/);
    expect(JSON.parse(readFileSync(join(repo.work, 'content/home/news/meta.json'), 'utf8')).fields.title).toBe('News');
  });

  test('makes Frost Fortune and what it is tied to stand out under the pointer, and dims the rest', async ({ page }) => {
    repo = await openRepo('casino');
    await page.goto(repo.url);
    await page.getByRole('tree', { name: 'Content' }).getByRole('treeitem', { name: /^Games\b/ }).click();
    await page.getByRole('button', { name: 'Graph', exact: true }).click();
    const net = page.locator('.net');
    const frost = net.getByRole('button', { name: /^Frost Fortune/ }).first();
    // The layout settles first; then the pointer rests on the node.
    await expect(async () => {
      await frost.hover({ force: true });
      await expect(frost).toHaveClass(/\blit\b/, { timeout: 500 });
    }).toPass({ timeout: 20_000 });
    await expect(net.locator('.sheet.focus')).toHaveCount(1);
    const lit = await net.locator('.n.lit').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label') ?? e.textContent ?? ''));
    for (const near of ['Northern Lights Jackpot', 'Nordhavn', 'Games that count', 'Spring spin race']) expect(lit.join(' | ')).toContain(near);
    expect(await net.locator('.n:not(.lit)').count()).toBeGreaterThan(0);
    expect(await net.locator('g.lit').count()).toBeGreaterThan(0);
  });
});

test.describe('the model', () => {
  test('offers the content type "Article" with the fields "title" and "teaser" that its JSON file in the repository defines', async ({ page }) => {
    repo = await openRepo('acme-content', {
      prepare: (work) => {
        const file = join(work, 'model/types/Article.json');
        const type = JSON.parse(readFileSync(file, 'utf8'));
        type.fields.push({ name: 'teaser', type: 'text' });
        writeFileSync(file, JSON.stringify(type, null, 2) + '\n');
      },
    });
    await page.goto(repo.url);
    await page.getByRole('button', { name: 'Model', exact: true }).click();
    await page.getByRole('complementary', { name: 'Model' }).getByRole('treeitem', { name: /^Article/ }).first().click();
    const graph = page.getByRole('main');
    await expect(graph.getByRole('textbox', { name: 'Name of the type' })).toHaveText(/Article/i);
    await expect(graph.getByRole('button', { name: 'Fold away the attributes of article' })).toBeVisible();
    // Title is Article's and Page's; Teaser is Article's alone.
    await expect(graph.getByRole('button', { name: 'Needed Title text' })).toHaveCount(2);
    await expect(graph.getByRole('button', { name: 'Optional Teaser text' })).toHaveCount(1);
    await expect(page.getByRole('contentinfo')).toContainText('No problems');
  });
});

test.describe('views and assets', () => {
  test('shows the view "home" of the change "home-view" as the denormalized data of that branch', async ({ page }) => {
    const was = readFileSync(join(FIXTURE_ACME, 'content/home/blog/post-1/meta.json'), 'utf8');
    repo = await openRepo('acme-content', {
      prepare: (work) => writeFileSync(join(work, 'content/home/blog/post-1/meta.json'), was.replace('"Spring sale"', '"Winter sale"')),
      branches: { 'change/home-view': { 'content/home/blog/post-1/meta.json': was } },
      checkout: 'change/home-view',
    });
    await page.goto(repo.url);
    await expect(page.getByRole('banner')).toContainText(/home view/i);
    await page.getByRole('button', { name: 'Views', exact: true }).click();
    await page.getByRole('complementary', { name: 'Views' }).getByRole('button', { name: /^Home\b/ }).click();
    await page.getByRole('button', { name: 'Problems and data (⌘J)' }).click();
    await page.getByRole('region', { name: 'Problems' }).getByRole('button', { name: 'Data' }).click();
    const data = page.getByRole('region', { name: /Problems|Data/ });
    await expect(data).toContainText('Spring sale');
    await expect(data).not.toContainText('Winter sale');
    await expect(data).toContainText(/"title":\s*"Spring sale"/);
  });

  test('uploads a picture into the asset folder under the key of its content hash and puts the key in the entry', async ({ page }) => {
    repo = await openRepo('casino');
    await page.goto(repo.url);
    await startChange(page, 'spring-campaign');
    await page.getByRole('tree', { name: 'Content' }).getByRole('treeitem', { name: /^Games\b/ }).click();
    await page.getByRole('tree', { name: 'Nested' }).getByRole('treeitem', { name: /^Frost Fortune/ }).first().click();
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"><rect width="8" height="8" fill="#0a7"/></svg>';
    const key = createHash('sha256').update(svg).digest('hex') + '.svg';
    await details(page).getByRole('button', { name: 'Change thumbnail' }).click();
    await page.locator('input[type=file]').setInputFiles({ name: 'hero.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(svg) });
    await expect.poll(() => existsSync(join(repo!.work, 'assets', key))).toBe(true);
    await expect.poll(() => fieldAt(repo!, 'change/spring-campaign', 'casino/games/slots/frost-fortune', 'thumbnail')).toBe(key);
    expect(readFileSync(join(repo.work, 'assets', key), 'utf8')).toBe(svg);
  });

  test('moves nothing on the screen while the details of "home" load, in a working copy of 10,000 entries', async ({ page }) => {
    test.setTimeout(180_000);
    repo = await openRepo('acme-content', {
      prepare: (work) => {
        for (let i = 0; i < 10_000; i++) {
          const dir = join(work, 'content/home/blog', `post-${i + 100}`);
          mkdirSync(dir, { recursive: true });
          writeFileSync(join(dir, 'meta.json'), `{\n  "type": "Article",\n  "fields": { "title": "Post ${i + 100}" }\n}\n`);
          writeFileSync(join(dir, 'index.md'), `Post ${i + 100}.\n`);
        }
      },
    });
    await page.goto(repo.url);
    await expect(page.getByRole('contentinfo')).toContainText('10008 entries', { timeout: 120_000 });
    const list = page.getByRole('tree', { name: 'Content' });
    await list.getByRole('treeitem', { name: 'Acme', exact: true }).press('ArrowRight');
    await list.getByRole('treeitem', { name: 'About us', exact: true }).click();
    await expect(details(page).getByRole('textbox', { name: 'Name' })).toHaveText('About us');
    await page.evaluate(() => {
      (window as unknown as { cls: number }).cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) (window as unknown as { cls: number }).cls += e.value;
      }).observe({ type: 'layout-shift', buffered: false });
    });
    await page.getByRole('tree', { name: 'Content' }).getByRole('treeitem', { name: 'Acme', exact: true }).click();
    await expect(details(page).getByRole('textbox', { name: 'Name' })).toHaveText('Acme');
    await page.waitForTimeout(2000);
    expect(await page.evaluate(() => (window as unknown as { cls: number }).cls)).toBe(0);
  });
});

test.describe('changes and their review requests', () => {
  test('sends a draft change for review: the branch is pushed and a pull request to main is opened', async ({ page }) => {
    repo = await openRepo('acme-content', { branches: { 'change/spring-campaign': { 'content/home/meta.json': home('Spring sale at Acme') } } });
    await page.goto(at(repo, '/changes/review/?name=spring-campaign'));
    await page.getByRole('button', { name: 'Send for review' }).last().click();
    await expect(page.getByRole('heading', { level: 1 })).toContainText(/Spring/i);
    expect([...repo.rrs.values()]).toMatchObject([{ head: 'change/spring-campaign', state: 'open' }]);
  });

  test('shows the approval, the comment and the failed check with the entry and field it concerns', async ({ page }) => {
    const rr: FakeRr = {
      number: 12,
      state: 'open',
      merged: false,
      head: 'change/spring-campaign',
      title: 'Spring campaign',
      reviews: [{ user: { login: 'alice' }, state: 'APPROVED', submitted_at: '2026-12-09T10:12:00Z' }],
      comments: [{ user: { login: 'bob' }, body: 'Can we shorten the title?', created_at: '2026-12-09T11:30:00Z' }],
      checks: [
        {
          name: 'foligraph check',
          status: 'completed',
          conclusion: 'failure',
          output: { text: '```json\n[{"entry":"home","field":"title","message":"the field \\"title\\" is too long"}]\n```' },
        },
      ],
      requiredReviewers: ['alice', 'editor-in-chief'],
    };
    repo = await openRepo('acme-content', { branches: { 'change/spring-campaign': { 'content/home/meta.json': home('Spring sale at Acme') } } });
    repo.rrs.set(12, rr);
    await page.goto(at(repo, '/changes/review/?name=spring-campaign'));
    const main = page.getByRole('main');
    await expect(main).toContainText('alice');
    await expect(main).toContainText('Approved');
    await expect(main).toContainText('Can we shorten the title?');
    await expect(main).toContainText('home / title');
    await expect(main).toContainText('failure');
    // Merge blocked without approval: the Studio says whose approval is missing and offers no merge.
    await expect(main).toContainText('Waiting for approval from editor-in-chief.');
    await expect(main.getByRole('button', { name: 'Merge', exact: true })).toBeDisabled();
  });

  test('merges an approved change: it lands on main and its branch is deleted', async ({ page }) => {
    repo = await openRepo('acme-content', { branches: { 'change/spring-campaign': { 'content/home/meta.json': home('Spring sale at Acme') } } });
    repo.rrs.set(1, { number: 1, state: 'open', merged: false, head: 'change/spring-campaign', title: 'Spring campaign', reviews: [{ user: { login: 'editor-in-chief' }, state: 'APPROVED', submitted_at: '2026-12-09T10:12:00Z' }], comments: [], checks: [{ name: 'foligraph check', status: 'completed', conclusion: 'success' }], requiredReviewers: ['editor-in-chief'] });
    await page.goto(at(repo, '/changes/review/?name=spring-campaign'));
    await expect(page.getByRole('main')).toContainText('Ready to merge.');
    await page.getByRole('main').getByRole('button', { name: 'Merge', exact: true }).click();
    await page.getByRole('dialog').getByRole('button', { name: /^Merge/ }).click();
    await expect.poll(() => fieldAt(repo!, 'main', 'home', 'title')).toBe('Spring sale at Acme');
    await expect.poll(() => repo!.branches()).toEqual(['main']);
  });

  test('shows the conflict on home / title with both values after main changed it, and resolves it', async ({ page }) => {
    repo = await openRepo('acme-content', { branches: { 'change/spring-campaign': { 'content/home/meta.json': home('Spring sale at Acme') } } });
    git(repo.work, 'checkout', '-q', 'main');
    writeFileSync(join(repo.work, 'content/home/meta.json'), home('Welcome to Acme'));
    git(repo.work, 'commit', '-qam', 'Typo fix');
    git(repo.work, 'push', '-q', 'origin', 'main');
    repo.rrs.set(1, { number: 1, state: 'open', merged: false, head: 'change/spring-campaign', title: 'Spring campaign', reviews: [], comments: [], checks: [], requiredReviewers: [] });
    await page.goto(at(repo, '/changes/review/?name=spring-campaign'));
    await page.getByRole('button', { name: 'Update from main' }).click();
    await expect(page).toHaveURL(/\/changes\/conflicts\//);
    const main = page.getByRole('main');
    await expect(main).toContainText('title');
    await expect(main).toContainText('Spring sale at Acme');
    await expect(main).toContainText('Welcome to Acme');
    await main.getByText('Spring sale at Acme').first().click();
    await main.getByRole('button', { name: /Resolve|Keep|Save|Commit/ }).last().click();
    await expect.poll(() => fieldAt(repo!, 'change/spring-campaign', 'home', 'title')).toBe('Spring sale at Acme');
    await expect.poll(() => repo!.log('change/spring-campaign').some((s) => /merge/i.test(s))).toBe(true);
  });

  test('discards a change in review: the review request is closed, the branch deleted, and it cannot be reopened', async ({ page }) => {
    repo = await openRepo('acme-content', { branches: { 'change/spring-campaign': { 'content/home/meta.json': home('Spring sale at Acme') } } });
    repo.rrs.set(1, { number: 1, state: 'open', merged: false, head: 'change/spring-campaign', title: 'Spring campaign', reviews: [], comments: [], checks: [], requiredReviewers: [] });
    await page.goto(at(repo, '/changes/'));
    await page.getByRole('button', { name: 'Discard', exact: true }).first().click();
    await page.getByRole('dialog').getByRole('button', { name: 'Discard change' }).click();
    await expect.poll(() => repo!.rrs.get(1)!.state).toBe('closed');
    await expect.poll(() => repo!.branches()).toEqual(['main']);
    await page.goto(at(repo, '/changes/review/?name=spring-campaign'));
    await page.getByRole('button', { name: 'Reopen' }).click();
    await expect(page.getByRole('alert').or(page.getByRole('status')).filter({ hasText: /no longer exists|cannot be reopened/ }).first()).toBeVisible();
    expect(repo.rrs.get(1)!.state).toBe('closed');
  });

  test('reopens a review request closed in the git hosting while its branch is still there', async ({ page }) => {
    repo = await openRepo('acme-content', { branches: { 'change/spring-campaign': { 'content/home/meta.json': home('Spring sale at Acme') } } });
    repo.rrs.set(1, { number: 1, state: 'closed', merged: false, head: 'change/spring-campaign', title: 'Spring campaign', reviews: [], comments: [], checks: [], requiredReviewers: [] });
    await page.goto(at(repo, '/changes/review/?name=spring-campaign'));
    await page.getByRole('button', { name: 'Reopen' }).click();
    await expect.poll(() => repo!.rrs.get(1)!.state).toBe('open');
    await expect(page.getByRole('main')).toContainText('Open');
  });

  test('says that the git hosting rejected the push of a change it was refused', async ({ page }) => {
    repo = await openRepo('acme-content', { branches: { 'change/spring-campaign': { 'content/home/meta.json': home('Spring sale at Acme') } } });
    git(repo.work, 'branch', '-q', '-D', 'change/spring-campaign');
    const hook = join(repo.origin, 'hooks/pre-receive');
    writeFileSync(hook, '#!/bin/sh\necho "Permission to acme/content.git denied to editor." >&2\nexit 1\n');
    chmodSync(hook, 0o755);
    await page.goto(repo.url);
    await startChange(page, 'denied');
    await rename(page, 'Acme', 'Not allowed');
    await expect(page.getByRole('banner')).toContainText(/not (committed|pushed)|denied|rejected/i);
    expect(repo.branches()).not.toContain('change/denied');
  });
});
