import { describe, expect, it } from 'vitest';
import { trimSlashes, trimTrailingSlashes } from '../src/index.js';
import { fileURLToPath } from 'node:url';
import {
  MemoryFileSystem,
  isConfigFile,
  readConfig,
  applyMigration,
  buildView,
  createEntry,
  depthFragments,
  findBinaryFiles,
  planPublication,
  proposeMigrations,
  readRepository,
  resolveView,
  validateRepository,
  type ContentType,
  type Repository,
  type ViewNode,
  type ViewDefinition,
  writeEntry,
  moveEntry,
  reorderChildren,
  canContain,
  readDiagram,
  writeDiagram,
  childTypesOf,
  validateMetamodel,
} from '../src/index.js';
import { NodeFileSystem } from '../src/node.js';

const FIXTURE = fileURLToPath(new URL('../../../fixtures/acme-content', import.meta.url));
const APP_DEMO = fileURLToPath(new URL('../../../fixtures/app-demo', import.meta.url));

async function fixtureInMemory(root = FIXTURE): Promise<MemoryFileSystem> {
  const disk = new NodeFileSystem(root);
  const mem = new MemoryFileSystem();
  const copy = async (dir: string) => {
    for (const item of await disk.list(dir)) {
      const p = dir ? `${dir}/${item.name}` : item.name;
      if (item.kind === 'directory') await copy(p);
      else await mem.writeText(p, await disk.readText(p));
    }
  };
  await copy('');
  return mem;
}

const errors = (repo: Repository) => validateRepository(repo).filter((f) => f.severity === 'error');

describe('content folder format', () => {
  it('reads pages and subpages as folders with index.md and meta.json', async () => {
    const repo = await readRepository(new NodeFileSystem(FIXTURE));
    expect(repo.graph.get('home/about')?.children).toEqual(['home/about/team']);
    expect(repo.graph.get('home/about/team')?.type).toBe('Page');
    expect(errors(repo)).toEqual([]);
  });

  it('creates an entry as a folder with index.md and meta.json', async () => {
    const fs = await fixtureInMemory();
    const repo = await readRepository(fs);
    await createEntry(fs, repo.config, 'home', 'news', 'Page', { title: 'News' }, 'Latest news.');
    expect(await fs.exists('content/home/news/index.md')).toBe(true);
    expect(JSON.parse(await fs.readText('content/home/news/meta.json'))).toEqual({ type: 'Page', fields: { title: 'News' } });
  });

  it('reports a file other than index.md and meta.json in a content folder', async () => {
    const fs = await fixtureInMemory();
    await fs.writeText('content/home/notes.txt', 'x');
    const found = validateRepository(await readRepository(fs));
    expect(found).toContainEqual(expect.objectContaining({ code: 'format.extra-file', entry: 'home' }));
  });

  it('keeps an entry once in the graph: changing an author changes only its meta.json', async () => {
    const repo = await readRepository(await fixtureInMemory());
    expect(repo.graph.get('home/blog/post-1')?.relations.author).toEqual([{ to: 'home/authors/jane', props: { role: 'author' } }]);
    expect(repo.graph.get('home/blog/post-2')?.relations.author).toEqual([{ to: 'home/authors/jane' }]);
  });
});

describe('validation (same findings in Studio, MCP and CI)', () => {
  it('reports a broken link with the entry, the field and the missing entry', async () => {
    const fs = await fixtureInMemory();
    await fs.writeText(
      'content/home/blog/post-1/meta.json',
      JSON.stringify({ type: 'Article', fields: { title: 'Spring sale' }, relations: { author: ['home/authors/john'] } }),
    );
    const found = errors(await readRepository(fs));
    expect(found).toEqual([
      expect.objectContaining({
        code: 'content.broken-link',
        entry: 'home/blog/post-1',
        relation: 'author',
        message: expect.stringContaining('home/authors/john'),
      }),
    ]);
  });

  it('rejects a metamodel field with an unknown data type at the path of the field', async () => {
    const fs = await fixtureInMemory();
    const page = JSON.parse(await fs.readText('model/types/Page.json')) as ContentType;
    (page.fields[0] as { type: string }).type = 'txt';
    await fs.writeText('model/types/Page.json', JSON.stringify(page));
    const found = errors(await readRepository(fs));
    expect(found).toContainEqual(
      expect.objectContaining({ code: 'schema', file: 'model/types/Page.json', pointer: '/fields/0/type', field: 'title' }),
    );
  });

  it('accepts a view definition and rejects one naming an unknown field', async () => {
    const fs = await fixtureInMemory();
    expect(errors(await readRepository(fs))).toEqual([]);
    const home = JSON.parse(await fs.readText('views/home.json'));
    home.fields.push('subtitle');
    await fs.writeText('views/home.json', JSON.stringify(home));
    expect(errors(await readRepository(fs))).toContainEqual(
      expect.objectContaining({ code: 'view.unknown-field', view: 'home', field: 'subtitle' }),
    );
  });

  it('reports a field the content type does not define (unmigrated content)', async () => {
    const fs = await fixtureInMemory();
    await fs.writeText('content/home/about/meta.json', JSON.stringify({ type: 'Page', fields: { title: 'About', legacyId: 7 } }));
    expect(errors(await readRepository(fs))).toContainEqual(
      expect.objectContaining({ code: 'content.unknown-field', entry: 'home/about', field: 'legacyId' }),
    );
  });

  it('rejects a committed binary file', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
    const found = await findBinaryFiles(['content/home/hero.jpg', 'content/home/index.md'], async (f) =>
      f.endsWith('.jpg') ? png : new TextEncoder().encode('# Home'),
    );
    expect(found).toEqual([expect.objectContaining({ code: 'repo.binary-file', file: 'content/home/hero.jpg' })]);
  });
});

describe('view resolution', () => {
  it('holds the whole tree in one view and embeds the author the relation points at, with the edge\'s properties', async () => {
    const repo = await readRepository(new NodeFileSystem(FIXTURE));
    const { document, deps } = resolveView(repo.views.home!, repo.graph, repo.metamodel);
    const home = document as ViewNode;
    expect(home.children?.map((c) => c.path)).toEqual(['home/about', 'home/authors', 'home/blog']);
    const post1 = home.children![2]!.children![0]!;
    expect(post1.path).toBe('home/blog/post-1');
    expect(post1.relations?.author).toEqual({ path: 'home/authors/jane', type: 'Author', fields: expect.objectContaining({ name: 'Jane Doe' }), edge: { role: 'author' } });
    expect(post1.fields).not.toHaveProperty('date'); // only the view's fields
    expect(deps.has('home/authors/jane')).toBe(true);
  });

  it('builds one file per variant and one fragment per child subtree', async () => {
    const repo = await readRepository(new NodeFileSystem(FIXTURE));
    const objects = new Map<string, string>();
    const built = await buildView(repo.views.home!, repo, objects);
    expect(Object.keys(built.manifest.variants)).toEqual(['full', 'summary', 'list']);
    expect(built.manifest.fragments.map((f) => f.at)).toEqual(['home/about', 'home/authors', 'home/blog']);
    for (const key of Object.values(built.manifest.variants)) expect(objects.has(key)).toBe(true);
    const list = JSON.parse(objects.get(built.manifest.variants.list!)!) as ViewNode;
    expect(list.children?.[0]).toEqual({ path: 'home/about', type: 'Page', fields: { title: 'About us' } });
  });

  it('fragments by field groups with a structure fragment', async () => {
    const repo = await readRepository(new NodeFileSystem(FIXTURE));
    const objects = new Map<string, string>();
    const built = await buildView(repo.views.blog!, repo, objects);
    expect(built.manifest.shape).toBe('collection');
    expect(built.manifest.fragments.map((f) => f.id)).toEqual(['structure', 'fields:teaser', 'fields:body']);
  });

  it('splits a tree into one fragment per depth level', async () => {
    const repo = await readRepository(new NodeFileSystem(FIXTURE));
    const { document } = resolveView(repo.views.home!, repo.graph, repo.metamodel);
    expect(depthFragments(document).map((l) => l.nodes.length)).toEqual([1, 3, 4]);
  });
});

describe('incremental publication', () => {
  it('rebuilds only the views whose projection includes the changed entry', async () => {
    const fs = await fixtureInMemory();
    const repo = await readRepository(fs);
    const first = await planPublication(repo, { branch: 'main', commit: 'a1b2c3d' });
    expect(first.rebuilt).toEqual(['blog', 'home']);

    await fs.writeText(
      'content/home/about/team/meta.json',
      JSON.stringify({ type: 'Page', fields: { title: 'Our team' } }),
    );
    const next = await readRepository(fs);
    const second = await planPublication(
      next,
      { branch: 'main', commit: 'e4f5a6b' },
      { previous: { pointer: first.pointer, deps: first.deps }, changes: { entries: ['home/about/team'], views: [], metamodel: false } },
    );
    // "home" reads home/about/team (depth 2); "blog" (articles only) does not.
    expect(second.rebuilt).toEqual(['home']);
    expect(second.pointer.views.blog).toEqual(first.pointer.views.blog);
    expect(second.pointer.views.home).not.toEqual(first.pointer.views.home);
  });

  it('rebuilds a view that read the target of a changed edge only when it follows that relation backwards', async () => {
    const fs = await fixtureInMemory();
    await fs.writeText('views/jane.json', JSON.stringify({ name: 'jane', root: { entry: 'home/authors/jane' }, relations: [], depth: 0 }));
    await fs.writeText('views/jane-articles.json', JSON.stringify({ name: 'jane-articles', root: { entry: 'home/authors/jane' }, relations: ['articles'], depth: 0 }));
    const repo = await readRepository(fs);
    const first = await planPublication(repo, { branch: 'main', commit: 'c1', createdAt: 't' });
    const post = JSON.parse(await fs.readText('content/home/blog/post-1/meta.json'));
    await fs.writeText('content/home/blog/post-1/meta.json', JSON.stringify({ ...post, fields: { ...post.fields, title: 'Summer sale' } }));
    const next = await readRepository(fs);
    const changes = { entries: ['home/blog/post-1'], added: [], views: [], metamodel: false };
    const incremental = await planPublication(next, { branch: 'main', commit: 'c2', createdAt: 't' }, { previous: { pointer: first.pointer, deps: first.deps }, changes });
    // "jane" read only the author the post points at; "jane-articles" lists the post through the inverse "articles".
    expect(incremental.rebuilt).toContain('jane-articles');
    expect(incremental.rebuilt).not.toContain('jane');
    const full = await planPublication(next, { branch: 'main', commit: 'c2', createdAt: 't' });
    expect(incremental.pointer).toEqual(full.pointer);
  });

  it('publishes incrementally exactly what a full rebuild publishes', async () => {
    const fs = await fixtureInMemory();
    const repo = await readRepository(fs);
    const first = await planPublication(repo, { branch: 'main', commit: 'c1', createdAt: 't' });
    await fs.writeText('content/home/authors/jane/meta.json', JSON.stringify({ type: 'Author', fields: { name: 'Jane Roe' } }));
    await createEntry(fs, repo.config, 'home/about', 'careers', 'Page', { title: 'Careers' });
    const next = await readRepository(fs);
    const changes = { entries: ['home/authors/jane', 'home/about/careers'], added: ['home/about/careers'], views: [], metamodel: false };
    const incremental = await planPublication(next, { branch: 'main', commit: 'c2', createdAt: 't' }, { previous: { pointer: first.pointer, deps: first.deps }, changes });
    const full = await planPublication(next, { branch: 'main', commit: 'c2', createdAt: 't' });
    expect(incremental.pointer).toEqual(full.pointer);
    expect(incremental.deps).toEqual(full.deps);
  });

  it('plans the publication of a merge on 10,000 entries within 1 minute, rebuilding only the views that read the changed entry', async () => {
    const fs = await fixtureInMemory();
    for (let i = 0; i < 10_000 - 8; i++) {
      await fs.writeText(`content/home/authors/a${i}/meta.json`, JSON.stringify({ type: 'Author', fields: { name: `Author ${i}` } }));
      await fs.writeText(`content/home/authors/a${i}/index.md`, '');
    }
    const repo = await readRepository(fs);
    expect(repo.graph.size).toBe(10_000);
    const first = await planPublication(repo, { branch: 'main', commit: 'earlier' });
    const started = performance.now();
    await fs.writeText('content/home/about/team/meta.json', JSON.stringify({ type: 'Page', fields: { title: 'Our team' } }));
    const next = await readRepository(fs);
    const second = await planPublication(
      next,
      { branch: 'main', commit: 'merged' },
      { previous: { pointer: first.pointer, deps: first.deps }, changes: { entries: ['home/about/team'], views: [], metamodel: false } },
    );
    const seconds = (performance.now() - started) / 1000;
    expect(second.rebuilt).toEqual(['home']);
    expect(second.pointer.views.blog).toEqual(first.pointer.views.blog);
    expect(seconds).toBeLessThan(60);
  }, 120_000);

  it('rebuilds a collection view when an entry of its type is added', async () => {
    const fs = await fixtureInMemory();
    const repo = await readRepository(fs);
    const first = await planPublication(repo, { branch: 'main', commit: 'c1' });
    await createEntry(fs, repo.config, 'home/blog', 'post-3', 'Article', { title: 'Third' });
    const next = await readRepository(fs);
    const second = await planPublication(
      next,
      { branch: 'main', commit: 'c2' },
      { previous: { pointer: first.pointer, deps: first.deps }, changes: { entries: ['home/blog/post-3'], views: [], metamodel: false } },
    );
    expect(second.rebuilt).toEqual(['blog', 'home']);
  });
});

describe('migration on metamodel change', () => {
  it('proposes renaming a renamed field in every affected entry and applies it', async () => {
    const repo = await readRepository(await fixtureInMemory());
    const after = structuredClone(repo.metamodel);
    const article = after.types.Article!;
    article.fields = article.fields.map((f) => (f.name === 'summary' ? { ...f, name: 'teaser' } : f));
    const [proposal] = proposeMigrations(repo.metamodel, after, repo.graph);
    expect(proposal?.affected).toEqual(['home/blog/post-1']);
    expect(proposal?.options[0]).toEqual({ kind: 'rename', type: 'Article', from: 'summary', to: 'teaser' });
    applyMigration(proposal!.options[0]!, repo.graph);
    expect(repo.graph.get('home/blog/post-1')?.fields).toHaveProperty('teaser', 'Everything 20% off.');
    expect(repo.graph.get('home/blog/post-1')?.fields).not.toHaveProperty('summary');
  });
});

describe('ordered children', () => {
  it('orders siblings by "order" in meta.json, then by name', async () => {
    const fs = await fixtureInMemory();
    const repo = await readRepository(fs);
    await createEntry(fs, repo.config, 'home', 'zeta', 'Page', { title: 'Zeta' }, '', 1);
    await createEntry(fs, repo.config, 'home', 'alpha', 'Page', { title: 'Alpha' }, '', 2);
    const after = await readRepository(fs);
    expect(after.graph.get('home')?.children).toEqual(['home/zeta', 'home/alpha', 'home/about', 'home/authors', 'home/blog']);
  });

  it('keeps an entry\'s order when it is saved without one', async () => {
    const fs = await fixtureInMemory();
    const repo = await readRepository(fs);
    await createEntry(fs, repo.config, 'home', 'news', 'Page', { title: 'News' }, '', 3);
    await writeEntry(fs, repo.config, { path: 'home/news', type: 'Page', fields: { title: 'Latest news' }, body: '' });
    expect(JSON.parse(await fs.readText('content/home/news/meta.json'))).toEqual({ type: 'Page', order: 3, fields: { title: 'Latest news' } });
  });
});

describe('embedded referenced subtrees ("referenceChildren")', () => {
  const view = (referenceChildren: ViewDefinition['referenceChildren']): ViewDefinition => ({
    name: 'pages', root: { type: 'Page' }, relations: ['contains', 'layout', 'block'], depth: 12, referenceDepth: 3, referenceChildren,
  });
  const find = (nodes: ViewNode[], path: string): ViewNode | undefined => {
    for (const n of nodes) {
      if (n.path === path) return n;
      const refs = Object.values(n.relations ?? {}).flat().filter((v): v is ViewNode => typeof v === 'object' && v !== null && 'path' in v);
      const hit = find([...(n.children ?? []), ...refs], path);
      if (hit) return hit;
    }
    return undefined;
  };

  it('embeds only the fields of a referenced entry by default', async () => {
    const repo = await readRepository(new NodeFileSystem(APP_DEMO));
    const pages = resolveView(view(undefined), repo.graph, repo.metamodel).document as ViewNode[];
    const home = find(pages, 'app/pages/home')!;
    expect((home.relations?.layout as ViewNode).children).toBeUndefined();
  });

  it('embeds the children of referenced entries down to the levels given per relation', async () => {
    const repo = await readRepository(new NodeFileSystem(APP_DEMO));
    const { document, deps } = resolveView(view({ layout: 1, block: 8 }), repo.graph, repo.metamodel);
    const home = find(document as ViewNode[], 'app/pages/home')!;
    const layout = home.relations?.layout as ViewNode;
    expect(layout.children?.map((r) => r.fields.name)).toEqual(['main', 'footer']);
    expect(layout.children?.[0]?.children).toBeUndefined(); // one level for "layout"
    const block = find(document as ViewNode[], 'app/pages/home/newsletter/block')!.relations?.block as ViewNode;
    expect(block.children?.[0]?.children?.map((w) => w.type)).toEqual(['RichText', 'Button']);
    expect(block.children?.[0]?.children?.[0]?.body).toContain('One email a month');
    expect(deps.has('app/blocks/newsletter/card/subscribe')).toBe(true); // a change in the block republishes the pages
  });

  it('applies a number to every relation and stops at a reference cycle', async () => {
    const fs = await fixtureInMemory(APP_DEMO);
    // the newsletter block shows itself: a cycle through "block"
    await fs.writeText('content/app/blocks/newsletter/self/meta.json', JSON.stringify({ type: 'BlockRef', order: 9, fields: {}, relations: { block: ['app/blocks/newsletter'] } }));
    await fs.writeText('content/app/blocks/newsletter/self/index.md', '');
    const repo = await readRepository(fs);
    const pages = resolveView(view(8), repo.graph, repo.metamodel).document as ViewNode[];
    const block = find(pages, 'app/pages/home/newsletter/block')!.relations?.block as ViewNode;
    const self = block.children?.find((c) => c.type === 'BlockRef');
    expect(self).toBeDefined();
    expect(self!.relations?.block).toEqual({ $ref: 'app/blocks/newsletter' }); // a stub: not expanded inside itself
  });
});

describe('composable app demo', () => {
  it('passes the check and composes a page from its layout, sections, nested widgets and blocks', async () => {
    const repo = await readRepository(new NodeFileSystem(APP_DEMO));
    expect(errors(repo)).toEqual([]);
    const objects = new Map<string, string>();
    const built = await buildView(repo.views.pages!, repo, objects);
    expect(built.manifest.fragments.map((f) => f.at)).toContain('app/pages/pricing');
    const pages = JSON.parse(objects.get(built.manifest.variants.full!)!) as ViewNode[];
    const pricing = pages.find((p) => p.path === 'app/pages/pricing')!;
    const tab = pricing.children![0]!.children![1]!.children![0]!; // Section > Tabs > Tab
    expect(tab.fields.label).toBe('Monthly');
    const card = tab.children![0]!.children![1]!.children![0]!; // Columns > Column > Card
    expect(card.children?.map((w) => w.type)).toEqual(['RichText', 'Button']);
    expect(card.children![1]!.relations?.page).toEqual({ path: 'app/pages/contact', type: 'Page', fields: expect.objectContaining({ route: '/contact' }) });
    const layout = pages.find((p) => p.path === 'app/pages/home')!.relations?.layout as ViewNode;
    expect(layout.children?.map((r) => r.children?.[0]?.type)).toEqual(['Slot', 'BlockRef']);
  });
});

describe('structural edits from the diagrams', () => {
  it('moves a widget into another box and rewrites every edge to it and its descendants', async () => {
    const fs = await fixtureInMemory(APP_DEMO);
    const repo = await readRepository(fs);
    // a menu item links to the careers page, a subpage of about: move careers to the top level of pages
    const { path, files, rewritten } = await moveEntry(fs, repo.config, repo.metamodel, repo.graph, 'app/pages/about/careers', 'app/pages', { index: 1 });
    expect(path).toBe('app/pages/careers');
    expect(await fs.exists('content/app/pages/about/careers')).toBe(false);
    expect(await fs.exists('content/app/pages/careers/jobs/tabs/design/index.md')).toBe(true);
    expect(rewritten).toEqual(['app/menus/main/about/careers']);
    expect(JSON.parse(await fs.readText('content/app/menus/main/about/careers/meta.json')).relations.page).toEqual(['app/pages/careers']);
    expect(files).toEqual(expect.arrayContaining(['content/app/pages/about/careers', 'content/app/pages/careers', 'content/app/menus/main/about/careers/meta.json']));
    const after = await readRepository(fs);
    expect(errors(after)).toEqual([]);
    expect(after.graph.get('app/pages')?.children.slice(0, 3)).toEqual(['app/pages/home', 'app/pages/careers', 'app/pages/about']);
  });

  it('refuses a move the new parent\'s type does not allow and a move into itself', async () => {
    const fs = await fixtureInMemory(APP_DEMO);
    const repo = await readRepository(fs);
    expect(canContain(repo.metamodel, 'Column', 'Card')).toBe(true);
    expect(canContain(repo.metamodel, 'Heading', 'Card')).toBe(false);
    await expect(moveEntry(fs, repo.config, repo.metamodel, repo.graph, 'app/pages/home/hero', 'app/pages/home/features/heading')).rejects.toThrow('A Heading cannot hold a Section');
    await expect(moveEntry(fs, repo.config, repo.metamodel, repo.graph, 'app/pages/about', 'app/pages/about/careers')).rejects.toThrow('into itself');
  });

  it('renumbers siblings in the order given, writing only what changed', async () => {
    const fs = await fixtureInMemory(APP_DEMO);
    const repo = await readRepository(fs);
    const sections = repo.graph.get('app/pages/home')!.children;
    expect(sections).toEqual(['app/pages/home/hero', 'app/pages/home/features', 'app/pages/home/news', 'app/pages/home/newsletter']);
    const files = await reorderChildren(fs, repo.config, repo.graph, 'app/pages/home', [sections[0]!, sections[2]!, sections[1]!, sections[3]!]);
    expect(files).toEqual(['content/app/pages/home/news/meta.json', 'content/app/pages/home/features/meta.json']);
    expect((await readRepository(fs)).graph.get('app/pages/home')!.children[1]).toBe('app/pages/home/news');
    await expect(reorderChildren(fs, repo.config, repo.graph, 'app/pages/home', [sections[0]!])).rejects.toThrow('every child');
  });

  it('keeps the metamodel diagram\'s positions beside the types folder', async () => {
    const fs = await fixtureInMemory(APP_DEMO);
    const repo = await readRepository(fs);
    expect(await readDiagram(fs, repo.config)).toEqual({ positions: {} });
    const file = await writeDiagram(fs, repo.config, { positions: { Page: { x: 10.4, y: 20 }, App: { x: 0, y: 0 } } });
    expect(file).toBe('model/diagram.json');
    expect(await fs.readText(file)).toBe('{\n  "positions": {\n    "App": {\n      "x": 0,\n      "y": 0\n    },\n    "Page": {\n      "x": 10,\n      "y": 20\n    }\n  }\n}\n');
    expect(errors(await readRepository(fs))).toEqual([]);
  });
});

describe('groups of content types', () => {
  it('expands "@<group>" in the containment\'s pairs to every content type of the group', async () => {
    const { metamodel } = await readRepository(new NodeFileSystem(APP_DEMO));
    expect(metamodel.relations.contains!.allow).toContainEqual({ from: ['Block', 'Card', 'Column', 'Section', 'Tab'], to: ['@widgets'] });
    expect(childTypesOf(metamodel, 'Section')).toEqual(['BlockRef', 'Button', 'Card', 'Columns', 'Heading', 'Hero', 'Image', 'Nav', 'RichText', 'Tabs', 'ViewList']);
    expect(childTypesOf(metamodel, 'Region')).toContain('Slot');
    expect(childTypesOf(metamodel, 'Folder')).toBeUndefined();
    expect(canContain(metamodel, 'Column', 'Heading')).toBe(true);
    expect(canContain(metamodel, 'Section', 'Column')).toBe(false); // a widget part, not a widget
  });

  it('reports a child of a type outside the group and a group no type belongs to', async () => {
    const fs = await fixtureInMemory(APP_DEMO);
    await fs.writeText('content/app/pages/home/hero/col/meta.json', JSON.stringify({ type: 'Column', fields: {} }));
    await fs.writeText('content/app/pages/home/hero/col/index.md', '');
    const repo = await readRepository(fs);
    expect(validateRepository(repo)).toContainEqual(expect.objectContaining({ code: 'content.child-type', entry: 'app/pages/home/hero/col' }));
    const contains = { ...repo.metamodel.relations.contains!, allow: [...repo.metamodel.relations.contains!.allow, { from: ['Section'], to: ['@gadgets'] }] };
    const relations = { ...repo.metamodel.relations, contains };
    const raw = Object.values(repo.metamodel.types).map((t) => ({ file: `model/types/${t.name}.json`, data: t }));
    const rawRelations = Object.values(relations).map((r) => ({ file: `model/relations/${r.name}.json`, data: r }));
    expect(validateMetamodel(raw, { types: repo.metamodel.types, relations }, rawRelations)).toContainEqual(
      expect.objectContaining({ code: 'metamodel.unknown-group', file: 'model/relations/contains.json', relation: 'contains' }),
    );
  });
});

describe('the configuration file', () => {
  it('is read under its name, foligraph.config.json, and under the working name it had before, cms.config.json', async () => {
    const now = await readConfig(new MemoryFileSystem({ 'foligraph.config.json': JSON.stringify({ contentDir: 'pages' }) }));
    expect(now.contentDir).toBe('pages');
    const before = await readConfig(new MemoryFileSystem({ 'cms.config.json': JSON.stringify({ contentDir: 'old' }) }));
    expect(before.contentDir).toBe('old');
    const both = await readConfig(new MemoryFileSystem({ 'foligraph.config.json': JSON.stringify({ contentDir: 'new' }), 'cms.config.json': JSON.stringify({ contentDir: 'old' }) }));
    expect(both.contentDir).toBe('new');
    expect(isConfigFile('cms.config.json') && isConfigFile('foligraph.config.json') && !isConfigFile('content/a/meta.json')).toBe(true);
  });
});

describe('slashes trimmed from a path or a URL', () => {
  it('drops the slashes at the end, or at both ends, and keeps those inside', () => {
    expect(trimTrailingSlashes('content//')).toBe('content');
    expect(trimTrailingSlashes('/a/b/')).toBe('/a/b');
    expect(trimSlashes('//owner/repo.git/')).toBe('owner/repo.git');
    expect(trimSlashes('///')).toBe('');
    expect(trimSlashes('a')).toBe('a');
  });

  it('takes linear time on a text of many slashes not at its end, where /\\/+$/ takes quadratic time', () => {
    const text = `${'/'.repeat(200_000)}x`;
    const started = performance.now();
    expect(trimTrailingSlashes(text)).toBe(text);
    expect(trimSlashes(text)).toBe('x');
    expect(performance.now() - started).toBeLessThan(100);
  });
});
