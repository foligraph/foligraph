import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import {
  MemoryFileSystem,
  applyMigration,
  buildView,
  incomingEdges,
  migrateRelations,
  planPublication,
  proposeMigrations,
  readRepository,
  resolveView,
  setEdges,
  validateRepository,
  writeEntry,
  createEntry,
  childTypesOf,
  type Repository,
  type ViewNode,
} from '../src/index.js';
import { NodeFileSystem } from '../src/node.js';

const FIXTURE = fileURLToPath(new URL('../../../fixtures/acme-content', import.meta.url));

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
const json = (v: unknown) => JSON.stringify(v, null, 2) + '\n';

/** A working copy in the format before relation types: reference fields and children lists. */
async function oldFormat(): Promise<MemoryFileSystem> {
  const fs = new MemoryFileSystem();
  await fs.writeText('foligraph.config.json', json({}));
  await fs.writeText('model/types/Site.json', json({ name: 'Site', fields: [{ name: 'title', type: 'text' }], children: ['Post', 'Person'] }));
  await fs.writeText(
    'model/types/Post.json',
    json({
      name: 'Post',
      fields: [
        { name: 'title', type: 'text', required: true },
        { name: 'author', type: 'reference', to: ['Person'], required: true, label: 'Author' },
        { name: 'related', type: 'reference', to: ['Post'], many: true },
      ],
      children: [],
    }),
  );
  await fs.writeText('model/types/Person.json', json({ name: 'Person', fields: [{ name: 'name', type: 'text' }], children: [] }));
  const entry = async (path: string, type: string, fields: object) => {
    await fs.writeText(`content/${path}/meta.json`, json({ type, fields }));
    await fs.writeText(`content/${path}/index.md`, '');
  };
  await entry('site', 'Site', { title: 'Site' });
  await entry('site/jane', 'Person', { name: 'Jane' });
  await entry('site/a', 'Post', { title: 'A', author: 'site/jane', related: ['site/b'] });
  await entry('site/b', 'Post', { title: 'B', author: 'site/jane' });
  await fs.writeText('views/site.json', json({ name: 'site', root: { entry: 'site' }, relations: ['children', 'author'], depth: 1 }));
  return fs;
}

describe('relation migration (foligraph migrate relations)', () => {
  it('reports the old format, then makes relation types, the containment and edges of it, and the check passes', async () => {
    const fs = await oldFormat();
    const before = await readRepository(fs);
    const codes = errors(before).map((f) => f.code);
    expect(codes).toContain('metamodel.reference-field');
    expect(codes).toContain('metamodel.children-list');

    const { plan, files } = await migrateRelations(fs, before);
    expect(plan.relations.map((r) => r.name)).toEqual(['author', 'related', 'contains']);
    expect(files).toEqual(expect.arrayContaining(['model/relations/author.json', 'model/relations/contains.json', 'content/site/a/meta.json', 'views/site.json']));

    expect(JSON.parse(await fs.readText('model/relations/author.json'))).toEqual({ name: 'author', label: 'Author', allow: [{ from: ['Post'], to: ['Person'] }], required: true });
    expect(JSON.parse(await fs.readText('model/relations/related.json'))).toEqual({ name: 'related', allow: [{ from: ['Post'], to: ['Post'] }], many: true });
    expect(JSON.parse(await fs.readText('model/relations/contains.json'))).toMatchObject({ kind: 'containment', allow: [{ from: ['Site'], to: ['Post', 'Person'] }] });
    expect(JSON.parse(await fs.readText('model/types/Post.json'))).toEqual({ name: 'Post', fields: [{ name: 'title', type: 'text', required: true }] });
    expect(JSON.parse(await fs.readText('content/site/a/meta.json'))).toEqual({
      type: 'Post',
      fields: { title: 'A' },
      relations: { author: ['site/jane'], related: ['site/b'] },
    });
    expect(JSON.parse(await fs.readText('views/site.json')).relations).toEqual(['contains', 'author']);

    const after = await readRepository(fs);
    expect(errors(after)).toEqual([]);
    expect(childTypesOf(after.metamodel, 'Post')).toEqual([]);
    // a second run has nothing to do
    expect((await migrateRelations(fs, after)).files).toEqual([]);
  });
});

describe('relation types and edges', () => {
  it('checks the edges of an entry against the relation types', async () => {
    const fs = await fixtureInMemory();
    await fs.writeText(
      'content/home/blog/post-1/meta.json',
      json({
        type: 'Article',
        fields: { title: 'Spring sale' },
        relations: {
          author: [{ to: 'home/about', role: 'boss' }, 'home/authors/jane'],
          contains: ['home/about'],
          likes: ['home/about'],
        },
      }),
    );
    await fs.writeText('content/home/about/meta.json', json({ type: 'Page', fields: { title: 'About us' }, relations: { author: ['home/authors/jane'] } }));
    const found = errors(await readRepository(fs));
    const at = (code: string) => found.filter((f) => f.code === code).map((f) => `${f.entry} ${f.relation}`);
    expect(at('content.relation-many')).toEqual(['home/blog/post-1 author']);
    expect(at('content.link-type')).toEqual(['home/blog/post-1 author']); // home/about is a Page
    expect(at('content.value')).toEqual(['home/blog/post-1 author']); // role "boss" is not an option
    expect(at('content.containment-edge')).toEqual(['home/blog/post-1 contains']);
    expect(at('content.unknown-relation')).toEqual(['home/blog/post-1 likes']);
    expect(at('content.relation-source')).toEqual(['home/about author']); // a Page has no author
  });

  it('checks the relation types: one containment, names and inverses unique, known types', async () => {
    const fs = await fixtureInMemory();
    await fs.writeText('model/relations/tree.json', json({ name: 'tree', kind: 'containment', allow: [{ from: ['*'], to: ['*'] }] }));
    await fs.writeText('model/relations/editor.json', json({ name: 'editor', inverse: 'articles', allow: [{ from: ['Article'], to: ['Writer'] }] }));
    await fs.writeText('model/relations/children.json', json({ name: 'children', allow: [{ from: ['Page'], to: ['Page'] }] }));
    const codes = errors(await readRepository(fs)).map((f) => `${f.code} ${f.relation}`);
    expect(codes).toContain('metamodel.containment tree');
    expect(codes).toContain('metamodel.duplicate-relation editor');
    expect(codes).toContain('metamodel.unknown-type editor');
    expect(codes).toContain('metamodel.reserved-relation children');
  });

  it('follows a relation backwards by its inverse name, with the edges\' properties', async () => {
    const repo = await readRepository(new NodeFileSystem(FIXTURE));
    const view = { name: 'authors', root: { type: 'Author' }, relations: ['articles'], depth: 0, fields: ['name'] };
    const [jane] = resolveView(view, repo.graph, repo.metamodel).document as ViewNode[];
    const articles = jane!.relations?.articles as ViewNode[];
    expect(articles.map((a) => a.path)).toEqual(['home/blog/post-1', 'home/blog/post-2']);
    expect(articles[0]!.edge).toEqual({ role: 'author' });
    expect(articles[1]!.edge).toBeUndefined();
  });

  it('gives the target paths of a relation the view does not follow but names among its fields', async () => {
    const repo = await readRepository(new NodeFileSystem(FIXTURE));
    const view = { name: 'b', root: { type: 'Article' }, relations: [], depth: 0, fields: ['title', 'author'] };
    const [post1] = resolveView(view, repo.graph, repo.metamodel).document as ViewNode[];
    expect(post1!.relations).toEqual({ author: 'home/authors/jane' });
  });

  it('puts the relations a field group names into its fragment', async () => {
    const repo = await readRepository(new NodeFileSystem(FIXTURE));
    const view = { name: 'b', root: { type: 'Article' }, relations: ['author'], depth: 0, fragments: [{ by: 'fields' as const, groups: { teaser: ['title', 'author'] } }] };
    const objects = new Map<string, string>();
    const built = await buildView(view, repo, objects);
    const key = built.manifest.fragments.find((f) => f.id === 'fields:teaser')!.object;
    const frag = JSON.parse(objects.get(key)!) as { fields: Record<string, unknown>; relations?: Record<string, Record<string, ViewNode>> };
    expect(frag.fields['home/blog/post-1']).toEqual({ title: 'Spring sale' });
    expect(frag.relations?.['home/blog/post-1']?.author).toMatchObject({ path: 'home/authors/jane', edge: { role: 'author' } });
  });

  it('sets and removes an entry\'s edges, keeps them when the entry is saved, and finds them from the target', async () => {
    const fs = await fixtureInMemory();
    const repo = await readRepository(fs);
    await createEntry(fs, repo.config, 'home/authors', 'john', 'Author', { name: 'John' });
    const next = await readRepository(fs);
    await setEdges(fs, next.config, next.graph, 'home/blog/post-2', 'author', [{ to: 'home/authors/john', props: { role: 'editor' } }]);
    expect(JSON.parse(await fs.readText('content/home/blog/post-2/meta.json')).relations).toEqual({ author: [{ to: 'home/authors/john', role: 'editor' }] });
    await writeEntry(fs, next.config, { path: 'home/blog/post-2', type: 'Article', fields: { title: 'Newer rockets' }, body: '' });
    const saved = await readRepository(fs);
    expect(saved.graph.get('home/blog/post-2')!.relations.author).toEqual([{ to: 'home/authors/john', props: { role: 'editor' } }]);
    expect(incomingEdges(saved.graph, 'home/authors/john')).toEqual([{ from: 'home/blog/post-2', relation: 'author', props: { role: 'editor' } }]);
    expect(errors(saved)).toEqual([]);
    await setEdges(fs, saved.config, saved.graph, 'home/blog/post-2', 'author', []);
    expect(JSON.parse(await fs.readText('content/home/blog/post-2/meta.json'))).not.toHaveProperty('relations');
  });

  it('rebuilds a view that follows an inverse when a new entry points at an entry it read', async () => {
    const fs = await fixtureInMemory();
    await fs.writeText('views/authors.json', json({ name: 'authors', root: { entry: 'home/authors/jane' }, relations: ['articles'], depth: 0 }));
    const repo = await readRepository(fs);
    const first = await planPublication(repo, { branch: 'main', commit: 'c1' });
    await createEntry(fs, repo.config, 'home/blog', 'post-3', 'Article', { title: 'Third' }, '', undefined, { author: [{ to: 'home/authors/jane' }] });
    const next = await readRepository(fs);
    const changes = { entries: ['home/blog/post-3'], added: ['home/blog/post-3'], views: [], metamodel: false };
    const second = await planPublication(next, { branch: 'main', commit: 'c2' }, { previous: { pointer: first.pointer, deps: first.deps }, changes });
    expect(second.rebuilt).toContain('authors');
  });

  it('proposes renaming a removed relation to an added one, and moves the edges', async () => {
    const repo = await readRepository(await fixtureInMemory());
    const after = structuredClone(repo.metamodel);
    after.relations.writer = { ...after.relations.author!, name: 'writer' };
    delete after.relations.author;
    const [proposal] = proposeMigrations(repo.metamodel, after, repo.graph);
    expect(proposal?.change).toEqual({ kind: 'relation-removed', relation: 'author' });
    expect(proposal?.affected).toEqual(['home/blog/post-1', 'home/blog/post-2']);
    expect(proposal?.options[0]).toEqual({ kind: 'rename-relation', from: 'author', to: 'writer' });
    applyMigration(proposal!.options[0]!, repo.graph);
    expect(repo.graph.get('home/blog/post-1')!.relations).toEqual({ writer: [{ to: 'home/authors/jane', props: { role: 'author' } }] });
  });
});
