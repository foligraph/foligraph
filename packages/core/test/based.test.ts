/** An entry based on another: what it takes, what it changes, what is locked, and what applications get. */
import { describe, expect, it } from 'vitest';
import {
  affectedViews,
  effectiveGraph,
  MemoryFileSystem,
  mergeEdges,
  moveEntry,
  planPublication,
  proposeMigrations,
  readRepository,
  resolveView,
  setEdges,
  splitOff,
  validateRepository,
  writeEntry,
  writeMigration,
  type Edge,
  type Override,
  type Repository,
  type ViewNode,
} from '../src/index.js';

const json = (v: unknown) => JSON.stringify(v, null, 2) + '\n';

/** Common page → Main page; a page has one layout and several sections. */
async function site(change: (files: Record<string, any>) => void = () => {}): Promise<{ fs: MemoryFileSystem; repo: Repository }> {
  const title = { name: 'title', type: 'text', required: true, role: 'title' };
  const files: Record<string, any> = {
    'foligraph.config.json': {},
    'model/types/Page.json': { name: 'Page', fields: [title, { name: 'intro', type: 'text' }, { name: 'theme', type: 'text', required: true }] },
    'model/types/Landing.json': { name: 'Landing', extends: 'Page', fields: [{ name: 'campaign', type: 'text' }] },
    'model/types/Layout.json': { name: 'Layout', fields: [title] },
    'model/types/Section.json': { name: 'Section', fields: [title, { name: 'text', type: 'text' }] },
    'model/types/Note.json': { name: 'Note', fields: [title] },
    'model/relations/holds.json': { name: 'holds', kind: 'containment', many: true, allow: [{ from: ['Page'], to: ['Note'] }] },
    'model/relations/layout.json': { name: 'layout', kind: 'composition', allow: [{ from: ['Page'], to: ['Layout'] }] },
    'model/relations/sections.json': { name: 'sections', kind: 'composition', many: true, props: [{ name: 'wide', type: 'boolean' }], allow: [{ from: ['Page'], to: ['Section'] }] },
    'content/standard/meta.json': { type: 'Layout', fields: { title: 'Standard' } },
    'content/wide/meta.json': { type: 'Layout', fields: { title: 'Wide' } },
    ...Object.fromEntries(['header', 'center', 'footer', 'hero', 'main-center'].map((n) => [`content/${n}/meta.json`, { type: 'Section', fields: { title: n, text: `${n} text` } }])),
    'content/common/meta.json': { type: 'Page', abstract: true, fields: { title: 'Common', theme: 'light', intro: 'Hello' }, relations: { layout: ['standard'], sections: ['header', 'center', 'footer'] } },
    'content/common/note/meta.json': { type: 'Note', fields: { title: 'For the common page' } },
    'content/main/meta.json': {
      type: 'Page',
      basedOn: 'common',
      fields: { title: 'Main' },
      relations: { sections: ['hero', 'main-center'] },
      overrides: { sections: { replace: { center: 'main-center' }, after: { hero: 'header' } } },
    },
    'views/pages.json': { name: 'pages', root: { type: 'Page' }, follow: [{ relation: 'layout' }, { relation: 'sections' }] },
  };
  change(files);
  for (const f of Object.keys(files)) if (f.startsWith('content/')) files[f.replace('meta.json', 'index.md')] ??= '';
  const fs = new MemoryFileSystem(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, typeof v === 'string' ? v : json(v)])));
  return { fs, repo: await readRepository(fs) };
}
const whole = (r: Repository, path: string) => effectiveGraph(r.graph, r.metamodel).get(path)!;
const to = (edges: Edge[] | undefined) => (edges ?? []).map((e) => e.to);
const meta = async (fs: MemoryFileSystem, path: string) => JSON.parse(await fs.readText(`content/${path}/meta.json`));
const errors = (r: Repository) => validateRepository(r).filter((f) => f.severity === 'error').map((f) => `${f.code} ${f.entry ?? f.view}`);

describe('an entry based on another', () => {
  it('has what it does not say itself from its base, and its own name', async () => {
    const { repo } = await site((f) => (f['content/common/index.md'] = 'Common words\n'));
    const main = whole(repo, 'main');
    expect(main.fields).toEqual({ title: 'Main', theme: 'light', intro: 'Hello' });
    expect(main.body).toBe('Common words\n');
    expect(to(main.relations.layout)).toEqual(['standard']);
    expect(main.taken!.fields).toEqual({ theme: 'common', intro: 'common', body: 'common' });
    expect(main.taken!.relations).toEqual({ layout: { standard: 'common' }, sections: { header: 'common', footer: 'common' } });
    // It holds what the base holds, as its own.
    expect(main.children).toEqual(['main/note']);
    expect(whole(repo, 'main/note')).toMatchObject({ basedOn: 'common/note', echo: true, fields: { title: 'For the common page' } });
    expect(errors(repo)).toEqual([]);
  });

  it('adds, replaces and hides single targets, in the order of the base', async () => {
    const { repo } = await site((f) => (f['content/main/meta.json'].overrides.sections.hide = ['footer']));
    expect(to(whole(repo, 'main').relations.sections)).toEqual(['header', 'hero', 'main-center']);
  });

  it('replaces the one target of a relation as a whole, and the value of a field', async () => {
    const { repo } = await site((f) => {
      f['content/main/meta.json'].relations.layout = ['wide'];
      f['content/main/meta.json'].fields.intro = 'Mine';
    });
    const main = whole(repo, 'main');
    expect(to(main.relations.layout)).toEqual(['wide']);
    expect(main.fields.intro).toBe('Mine');
  });

  it('gets at once what the base gets, through any number of bases', async () => {
    const { repo } = await site((f) => {
      f['content/common/meta.json'].relations.sections.push('news');
      f['content/news/meta.json'] = { type: 'Section', fields: { title: 'News' } };
      f['content/spring/meta.json'] = { type: 'Landing', basedOn: 'main', fields: { title: 'Spring', campaign: 'x' } };
    });
    expect(to(whole(repo, 'main').relations.sections)).toEqual(['header', 'hero', 'main-center', 'footer', 'news']);
    const spring = whole(repo, 'spring');
    expect(to(spring.relations.sections)).toEqual(['header', 'hero', 'main-center', 'footer', 'news']);
    // Each thing is said to come from the entry that says it.
    expect(spring.taken!.relations.sections).toMatchObject({ header: 'common', hero: 'main' });
    expect(spring.reads).toEqual(['main', 'common']);
    expect(errors(repo)).toEqual([]);
  });

  it('is the same whether it is written from the list or read into it', () => {
    let seed = 7;
    const next = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    for (let i = 0; i < 4000; i++) {
      const base: Edge[] = ['a', 'b', 'c', 'd'].slice(0, next(5)).map((t) => ({ to: t }));
      const extra = ['x', 'y', 'z'].slice(0, next(4));
      let over: Override = {};
      // Some of the base's are hidden or replaced, the own ones stand anywhere.
      const rows = base.flatMap((e): Edge[] => {
        const what = next(5);
        if (what === 0) return [];
        if (what === 1 && extra.length) {
          const o = extra.pop()!;
          over = { replace: { ...over.replace, [e.to]: o } };
          return [{ to: o }];
        }
        return [what === 2 ? { to: e.to, props: { wide: true } } : e];
      });
      for (const o of extra) rows.splice(next(rows.length + 1), 0, { to: o });
      const said = splitOff(base, rows, over, true);
      expect(mergeEdges(base, said.own, said.over, true).map((x) => x.edge)).toEqual(rows);
    }
    expect(() => splitOff([{ to: 'a' }, { to: 'b' }], [{ to: 'b' }, { to: 'a' }], {}, true)).toThrow('order of the base');
  });
});

describe('checks of a base', () => {
  it('finds a base that is missing, of another type, or based on itself', async () => {
    expect(errors((await site((f) => (f['content/main/meta.json'].basedOn = 'gone'))).repo)).toContain('content.broken-base main');
    expect(errors((await site((f) => (f['content/main/meta.json'].basedOn = 'header'))).repo)).toContain('content.base-type main');
    const { repo } = await site((f) => (f['content/common/meta.json'].basedOn = 'main'));
    expect(errors(repo)).toEqual(expect.arrayContaining(['content.base-circle common', 'content.base-circle main']));
    // A page cannot be based on a special kind of page.
    const { repo: kind } = await site((f) => (f['content/common/meta.json'].type = 'Landing'));
    expect(errors(kind)).toContain('content.base-type main');
  });

  it('lets the base meet what is required, and leave things open itself', async () => {
    const { repo } = await site((f) => delete f['content/common/meta.json'].fields.theme);
    expect(errors(repo)).toEqual(['content.required main']);
  });

  it('says what is wrong in the base once', async () => {
    const { repo } = await site((f) => {
      f['content/common/meta.json'].fields.intro = 5;
      f['content/common/meta.json'].relations.sections.push('gone');
    });
    expect(errors(repo).sort()).toEqual(['content.broken-link common', 'content.value common']);
  });

  it('finds what is changed though the base locks it', async () => {
    const lock = { fields: ['theme'], relations: { sections: ['header', 'center'], layout: ['standard'] } };
    const { repo } = await site((f) => {
      f['content/common/meta.json'].locked = lock;
      f['content/main/meta.json'].fields.theme = 'dark';
      f['content/main/meta.json'].relations.layout = ['wide'];
      f['content/spring/meta.json'] = { type: 'Page', basedOn: 'main', fields: { title: 'Spring' }, overrides: { sections: { hide: ['header'] } } };
    });
    expect(errors(repo).sort()).toEqual(['content.locked main', 'content.locked main', 'content.locked main', 'content.locked spring']);
    const { repo: fine } = await site((f) => (f['content/common/meta.json'].locked = { relations: { sections: ['footer'] } }));
    expect(errors(fine)).toEqual([]);
  });
});

describe('what applications get', () => {
  it('is whole, without what is only a base', async () => {
    const { repo } = await site();
    const pages = resolveView(repo.views.pages!, repo.graph, repo.metamodel);
    const list = pages.document as ViewNode[];
    expect(list.map((p) => p.path)).toEqual(['main']);
    expect(list[0]!.fields).toEqual({ title: 'Main', theme: 'light', intro: 'Hello' });
    expect((list[0]!.relations!.sections as ViewNode[]).map((s) => s.path)).toEqual(['header', 'hero', 'main-center', 'footer']);
    expect(pages.deps.has('common')).toBe(true);
    // What belongs to the base alone is left out with it.
    const notes = { name: 'notes', root: { type: 'Note' }, follow: [] };
    expect((resolveView(notes, repo.graph, repo.metamodel).document as ViewNode[]).map((n) => n.path)).toEqual(['main/note']);
    expect(errors((await site((f) => (f['views/one.json'] = { name: 'one', root: { entry: 'common' }, follow: [] }))).repo)).toEqual(['view.prototype common']);
  });

  it('is built again when the base changes, and the same as a full build', async () => {
    const { repo } = await site((f) => (f['views/layouts.json'] = { name: 'layouts', root: { type: 'Layout' }, follow: [] }));
    const first = await planPublication(repo, { branch: 'main', commit: 'a' });
    const previous = { pointer: first.pointer, deps: first.deps };
    const changes = { entries: ['common'], added: [], views: [], metamodel: false };
    const { repo: next } = await site((f) => {
      f['views/layouts.json'] = { name: 'layouts', root: { type: 'Layout' }, follow: [] };
      f['content/common/meta.json'].fields.intro = 'Other';
    });
    expect([...affectedViews(next, previous, changes)]).toContain('pages');
    const again = await planPublication(next, { branch: 'main', commit: 'b' }, { previous, changes });
    const full = await planPublication(next, { branch: 'main', commit: 'b' });
    expect(again.pointer.views).toEqual(full.pointer.views);
    expect(again.pointer.views.pages).not.toEqual(first.pointer.views.pages);
  });
});

describe('what writes files', () => {
  it('writes only what differs, and keeps what is said of the base', async () => {
    const { fs, repo } = await site();
    await setEdges(fs, repo.config, repo.graph, 'main', 'layout', [{ to: 'wide' }]);
    const said = await meta(fs, 'main');
    expect(Object.keys(said)).toEqual(['type', 'basedOn', 'fields', 'relations', 'overrides']);
    expect(said.fields).toEqual({ title: 'Main' });
    await writeEntry(fs, repo.config, { path: 'main', type: 'Page', fields: { title: 'Start' }, body: '' });
    expect(await meta(fs, 'main')).toEqual({ ...said, fields: { title: 'Start' } });
    await writeEntry(fs, repo.config, { path: 'main', type: 'Page', fields: { title: 'Start' }, body: '', basedOn: undefined, overrides: undefined });
    expect(await meta(fs, 'main')).not.toHaveProperty('basedOn');
  });

  it('follows an entry that is moved, as a base and as one of its parts', async () => {
    const { fs, repo } = await site((f) => (f['content/common/meta.json'].locked = { relations: { sections: ['header'] } }));
    await moveEntry(fs, repo.config, repo.metamodel, repo.graph, 'common', '', { name: 'shared' });
    await moveEntry(fs, repo.config, repo.metamodel, repo.graph, 'header', '', { name: 'top' });
    await moveEntry(fs, repo.config, repo.metamodel, repo.graph, 'center', '', { name: 'middle' });
    expect(await meta(fs, 'main')).toMatchObject({ basedOn: 'shared', fields: { title: 'Main' }, overrides: { sections: { replace: { middle: 'main-center' }, after: { hero: 'top' } } } });
    expect((await meta(fs, 'shared')).locked).toEqual({ relations: { sections: ['top'] } });
    const r = await readRepository(fs);
    expect(to(whole(r, 'main').relations.sections)).toEqual(['top', 'hero', 'main-center', 'footer']);
  });

  it('takes a renamed relation along, and does not ask for what the base has', async () => {
    const { fs, repo } = await site();
    const after = structuredClone(repo.metamodel);
    after.relations.parts = { ...after.relations.sections!, name: 'parts' };
    delete after.relations.sections;
    after.types.Page!.fields.find((f) => f.name === 'intro')!.required = true;
    const asked = proposeMigrations(repo.metamodel, after, repo.graph);
    expect(asked.map((p) => [p.change.kind, p.affected])).toEqual([['relation-removed', ['common', 'main']]]);
    await writeMigration(fs, repo.config, { kind: 'rename-relation', from: 'sections', to: 'parts' }, repo.graph);
    expect((await meta(fs, 'main')).overrides).toEqual({ parts: { replace: { center: 'main-center' }, after: { hero: 'header' } } });
  });
});
