/** Content types that extend one another, and entries composed of shared parts. */
import { describe, expect, it } from 'vitest';
import {
  MemoryFileSystem,
  allowedChildTypes,
  childTypesOf,
  compositionsFrom,
  fieldsOf,
  isA,
  planPublication,
  proposeMigrations,
  readRepository,
  relationsFrom,
  resolveView,
  subtypesOf,
  targetTypesOf,
  validateRepository,
  type Repository,
  type ViewNode,
} from '../src/index.js';

const json = (v: unknown) => JSON.stringify(v, null, 2) + '\n';
const codes = (repo: Repository) => validateRepository(repo).filter((f) => f.severity === 'error').map((f) => f.code);

/** A small site: Site → Page → Layout → Section → Section → Widget, and a game rail that is a widget. */
async function site(change: (files: Record<string, unknown>) => void = () => {}): Promise<{ fs: MemoryFileSystem; repo: Repository }> {
  const title = { name: 'title', type: 'text', required: true };
  const files: Record<string, unknown> = {
    'foligraph.config.json': {},
    'model/types/Folder.json': { name: 'Folder', fields: [title] },
    'model/types/Site.json': { name: 'Site', fields: [title] },
    'model/types/Casino.json': { name: 'Casino', extends: 'Site', fields: [{ name: 'minAge', type: 'number', required: true }] },
    'model/types/Page.json': { name: 'Page', fields: [title] },
    'model/types/Layout.json': { name: 'Layout', fields: [title] },
    'model/types/Section.json': { name: 'Section', fields: [title] },
    'model/types/PageContent.json': { name: 'PageContent', extends: 'Section', fields: [] },
    'model/types/Widget.json': { name: 'Widget', abstract: true, fields: [title, { name: 'device', type: 'text' }] },
    'model/types/Text.json': { name: 'Text', extends: 'Widget', fields: [] },
    'model/types/GameRail.json': { name: 'GameRail', extends: 'Widget', fields: [{ name: 'maxItems', type: 'number' }] },
    'model/relations/contains.json': { name: 'contains', kind: 'containment', many: true, allow: [{ from: ['Folder'], to: ['*'] }] },
    'model/relations/pages.json': { name: 'pages', kind: 'composition', many: true, inverse: 'sites', allow: [{ from: ['Site'], to: ['Page'] }] },
    'model/relations/layout.json': { name: 'layout', kind: 'composition', required: true, allow: [{ from: ['Page'], to: ['Layout'] }] },
    'model/relations/parts.json': {
      name: 'parts', kind: 'composition', many: true, inverse: 'partOf',
      allow: [{ from: ['Layout', 'Page'], to: ['Section'] }, { from: ['Section'], to: ['Section', 'Widget'] }],
    },
    'model/relations/audience.json': { name: 'audience', allow: [{ from: ['Widget'], to: ['Folder'] }] },
    'content/casino/meta.json': { type: 'Casino', fields: { title: 'Casino', minAge: 18 }, relations: { pages: ['lobby', 'help'] } },
    'content/support/meta.json': { type: 'Site', fields: { title: 'Support' }, relations: { pages: ['help'] } },
    'content/lobby/meta.json': { type: 'Page', fields: { title: 'Lobby' }, relations: { layout: ['main'], parts: ['games'] } },
    'content/help/meta.json': { type: 'Page', fields: { title: 'Help' }, relations: { layout: ['main'] } },
    'content/main/meta.json': { type: 'Layout', fields: { title: 'Main' }, relations: { parts: ['head', 'place'] } },
    'content/head/meta.json': { type: 'Section', fields: { title: 'Head' }, relations: { parts: ['words'] } },
    'content/place/meta.json': { type: 'PageContent', fields: { title: 'The page' } },
    'content/games/meta.json': { type: 'Section', fields: { title: 'Games' }, relations: { parts: ['inner', 'words'] } },
    'content/inner/meta.json': { type: 'Section', fields: { title: 'Inner' }, relations: { parts: ['rail'] } },
    'content/rail/meta.json': { type: 'GameRail', fields: { title: 'New games', device: 'mobile', maxItems: 8 } },
    'content/words/meta.json': { type: 'Text', fields: { title: 'Words' } },
    'views/widgets.json': { name: 'widgets', root: { type: 'Widget' }, relations: [], depth: 0 },
    'views/lobby.json': { name: 'lobby', root: { entry: 'lobby' }, relations: ['layout', 'parts'], depth: 0, referenceDepth: 6 },
  };
  change(files);
  const fs = new MemoryFileSystem();
  for (const [file, data] of Object.entries(files)) {
    await fs.writeText(file, json(data));
    if (file.startsWith('content/')) await fs.writeText(file.replace('meta.json', 'index.md'), file === 'content/words/meta.json' ? 'Welcome.\n' : '');
  }
  return { fs, repo: await readRepository(fs) };
}

describe('content types that extend one another', () => {
  it('give a type the fields and the relations of its parent', async () => {
    const { repo } = await site();
    const mm = repo.metamodel;
    expect(fieldsOf(mm, 'GameRail').map((f) => f.name)).toEqual(['title', 'device', 'maxItems']);
    expect(mm.types.GameRail!.fields.map((f) => f.name)).toEqual(['maxItems']);
    expect(relationsFrom(mm, 'GameRail').map((r) => r.name)).toEqual(['audience']);
    expect(isA(mm, 'Casino', 'Site')).toBe(true);
    expect(isA(mm, 'Site', 'Casino')).toBe(false);
    expect(subtypesOf(mm, 'Widget').sort()).toEqual(['GameRail', 'Text']);
  });

  it('let a type be used wherever its parent may be', async () => {
    const { repo } = await site();
    const parts = repo.metamodel.relations.parts!;
    expect(codes(repo)).toEqual([]);
    expect(targetTypesOf(repo.metamodel, parts, 'Section')!.sort()).toEqual(['GameRail', 'PageContent', 'Section', 'Text', 'Widget']);
    expect(compositionsFrom(repo.metamodel, 'Page').map((r) => r.name)).toEqual(['parts', 'layout']);
    // Not the other way round: a page holds sections, not widgets.
    const wrong = await site((f) => ((f['content/lobby/meta.json'] as { relations: object }).relations = { layout: ['main'], parts: ['rail'] }));
    expect(codes(wrong.repo)).toEqual(['content.link-type']);
  });

  it('put the parts of a page into the place its layout has for them, and say where there is none', async () => {
    const into = (f: Record<string, unknown>) => {
      const parts = f['model/relations/parts.json'] as { allow: { from: string[]; to: string[] }[] };
      parts.allow[0]!.from = ['Layout'];
      f['model/relations/content.json'] = { name: 'content', kind: 'composition', many: true, into: 'layout', allow: [{ from: ['Page'], to: ['Section'] }] };
      f['model/types/PageContent.json'] = { name: 'PageContent', extends: 'Section', slot: true, fields: [] };
      (f['content/lobby/meta.json'] as { relations: object }).relations = { layout: ['main'], content: ['games'] };
    };
    const found = (repo: Awaited<ReturnType<typeof site>>['repo']) => validateRepository(repo).filter((x) => x.code === 'content.no-place' || x.code === 'metamodel.into');
    const good = await site(into);
    expect(codes(good.repo)).toEqual(codes((await site()).repo));
    // Taken out of the layout, the place is missing for the page that has sections, and for no other.
    const gone = await site((f) => (into(f), ((f['content/main/meta.json'] as { relations: object }).relations = { parts: ['head'] })));
    expect(found(gone.repo).map((x) => [x.code, x.entry, x.relation])).toEqual([['content.no-place', 'lobby', 'content']]);
    expect(found(gone.repo)[0]!.message).toContain('"main"');
    // Deeper in the layout it is found.
    const deep = await site((f) => {
      into(f);
      (f['content/main/meta.json'] as { relations: object }).relations = { parts: ['head'] };
      (f['content/head/meta.json'] as { relations: object }).relations = { parts: ['words', 'place'] };
    });
    expect(found(deep.repo)).toEqual([]);
    // It goes into one entry that the source names, at a place some type marks.
    const bad = async (change: (f: Record<string, unknown>) => void) => found((await site((f) => (into(f), change(f)))).repo).filter((x) => x.code === 'metamodel.into').length;
    const content = (f: Record<string, unknown>) => f['model/relations/content.json'] as { into: string; kind?: string };
    expect(await bad((f) => (content(f).into = 'nothing'))).toBe(1);
    expect(await bad((f) => (content(f).into = 'content'))).toBe(1);
    expect(await bad((f) => (content(f).into = 'pages'))).toBe(2);
    expect(await bad((f) => delete content(f).kind)).toBe(1);
    expect(await bad((f) => (f['model/types/PageContent.json'] = { name: 'PageContent', extends: 'Section', fields: [] }))).toBe(1);
  });

  it('keep an abstract type without entries of its own', async () => {
    const { repo } = await site((f) => (f['content/rail/meta.json'] = { type: 'Widget', fields: { title: 'A widget' } }));
    expect(codes(repo)).toEqual(['content.abstract-type']);
    expect(childTypesOf(repo.metamodel, 'Folder')).toBeUndefined();
    expect(allowedChildTypes(repo.metamodel, 'Folder')).not.toContain('Widget');
    expect(allowedChildTypes(repo.metamodel, 'Folder')).toContain('GameRail');
  });

  it('check the fields an entry has from its parents', async () => {
    const { repo } = await site((f) => (f['content/rail/meta.json'] = { type: 'GameRail', fields: { device: 'mobile', columns: 3 } }));
    expect(codes(repo).sort()).toEqual(['content.required', 'content.unknown-field']);
  });

  it('report an unknown parent, a circle and a field defined twice', async () => {
    const type = (name: string, parent: string, fields: object[] = []) => ({ name, extends: parent, fields });
    const { repo } = await site((f) => {
      f['model/types/Text.json'] = type('Text', 'Nothing', [{ name: 'title', type: 'text' }]);
      f['model/types/GameRail.json'] = type('GameRail', 'Widget', [{ name: 'device', type: 'text' }, { name: 'maxItems', type: 'number' }]);
      f['model/types/A.json'] = type('A', 'B');
      f['model/types/B.json'] = type('B', 'A');
    });
    const found = validateRepository(repo).filter((x) => x.code.startsWith('metamodel.')).map((x) => `${x.code} ${x.file}`);
    expect(found.sort()).toEqual([
      'metamodel.extends-circle model/types/A.json',
      'metamodel.extends-circle model/types/B.json',
      'metamodel.inherited-field model/types/GameRail.json',
      'metamodel.unknown-parent model/types/Text.json',
    ]);
  });

  it('give a view of a type the entries of the types that extend it, and rebuild it when one changes', async () => {
    const { repo } = await site();
    const { document } = resolveView(repo.views.widgets!, repo.graph, repo.metamodel);
    expect((document as ViewNode[]).map((n) => n.type)).toEqual(['GameRail', 'Text']);
    const first = await planPublication(repo, { branch: 'main', commit: 'a' });
    const next = await site((f) => (f['content/new/meta.json'] = { type: 'Text', fields: { title: 'New' } }));
    const changes = { entries: ['new'], added: ['new'], views: [], metamodel: false };
    const second = await planPublication(next.repo, { branch: 'main', commit: 'b' }, { previous: { pointer: first.pointer, deps: first.deps }, changes });
    expect(second.rebuilt).toEqual(['widgets']);
  });

  it('propose a migration for the entries of every type a changed parent has', async () => {
    const { repo } = await site();
    const after = { ...repo.metamodel, types: { ...repo.metamodel.types, Widget: { ...repo.metamodel.types.Widget!, fields: repo.metamodel.types.Widget!.fields.filter((f) => f.name !== 'device') } } };
    const found = proposeMigrations(repo.metamodel, after, repo.graph);
    expect(found.map((p) => [p.change, p.affected])).toEqual([[{ kind: 'field-removed', type: 'GameRail', field: 'device' }, ['rail']]]);
  });
});

describe('entries composed of parts', () => {
  it('keep a shared part once and give it in each whole, with its text', async () => {
    const { repo } = await site();
    const { document } = resolveView(repo.views.lobby!, repo.graph, repo.metamodel);
    type Parts = { relations: { layout: ViewNode & Parts; parts: (ViewNode & Parts)[] } };
    const lobby = document as ViewNode & Parts;
    const [head, place] = lobby.relations.layout.relations.parts;
    expect(place!.type).toBe('PageContent');
    expect(head!.relations.parts[0]).toMatchObject({ path: 'words', body: 'Welcome.\n' });
    const [inner, words] = lobby.relations.parts[0]!.relations.parts;
    expect(inner!.relations.parts[0]!.path).toBe('rail');
    expect(words!.path).toBe('words');
  });

  it('report an entry that is a part of itself', async () => {
    const { repo } = await site((f) => ((f['content/inner/meta.json'] as { relations: object }).relations = { parts: ['rail', 'games'] }));
    const found = validateRepository(repo).filter((f) => f.severity === 'error');
    expect(found.map((f) => f.code)).toEqual(['content.part-circle']);
    expect(found[0]!.message).toContain('games → inner → games');
  });
});
