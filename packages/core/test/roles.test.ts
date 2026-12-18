import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { arrangeOf, fieldWithRole, isSlot, MemoryFileSystem, readRepository, validateRepository, type ContentType } from '../src/index';
import { NodeFileSystem } from '../src/node';

async function findings(types: (ContentType & Record<string, unknown>)[]) {
  const files = Object.fromEntries(types.map((t) => [`model/types/${t.name}.json`, JSON.stringify(t)]));
  const repo = await readRepository(new MemoryFileSystem({ 'foligraph.config.json': '{}', ...files }));
  return { mm: repo.metamodel, codes: validateRepository(repo).map((f) => `${f.code} ${f.field ?? ''}`.trim()) };
}

describe('what a field is to its entry', () => {
  it('is said by its role, not by its name, and taken over by the types that extend it', async () => {
    const { mm, codes } = await findings([
      { name: 'Wpis', fields: [{ name: 'title', type: 'text' }, { name: 'naglowek', type: 'text', role: 'title' }, { name: 'adres', type: 'text', role: 'slug' }] },
      { name: 'Post', extends: 'Wpis', fields: [] },
      { name: 'Bare', fields: [{ name: 'title', type: 'text' }] },
    ]);
    expect(codes).toEqual([]);
    expect(fieldWithRole(mm, 'Post', 'title')!.name).toBe('naglowek');
    expect(fieldWithRole(mm, 'Post', 'slug')!.name).toBe('adres');
    expect(fieldWithRole(mm, 'Bare', 'title')).toBeNull();
  });

  it('is one text, once in a type and those it extends', async () => {
    const { codes } = await findings([
      { name: 'Base', fields: [{ name: 'name', type: 'text', role: 'title' }] },
      { name: 'Twice', extends: 'Base', fields: [{ name: 'other', type: 'text', role: 'title' }] },
      { name: 'Number', fields: [{ name: 'size', type: 'number', role: 'title' }, { name: 'tags', type: 'text', many: true, role: 'slug' }] },
    ]);
    expect(codes.sort()).toEqual(['metamodel.field-role other', 'metamodel.field-role size', 'metamodel.field-role tags']);
  });
});

describe('where parts stand', () => {
  it('is said by a type, and taken over by the types that extend it', async () => {
    const { mm, codes } = await findings([
      { name: 'Section', fields: [] },
      { name: 'Columns', extends: 'Section', arrange: 'row', fields: [] },
      { name: 'Narrow', extends: 'Columns', arrange: 'column', fields: [] },
      { name: 'Thirds', extends: 'Columns', fields: [] },
      { name: 'Place', extends: 'Section', slot: true, fields: [] },
      { name: 'Place2', extends: 'Place', fields: [] },
    ]);
    expect(codes).toEqual([]);
    expect(['Section', 'Columns', 'Narrow', 'Thirds'].map((t) => arrangeOf(mm, t))).toEqual(['column', 'row', 'column', 'row']);
    expect(['Section', 'Place', 'Place2'].map((t) => isSlot(mm, t))).toEqual([false, true, true]);
  });

  it('is one of two words', async () => {
    const { codes } = await findings([{ name: 'Grid', arrange: 'masonry', fields: [] } as unknown as ContentType & Record<string, unknown>]);
    expect(codes).toEqual(['schema']);
  });
});

describe('a headless metamodel', () => {
  it('has no word for how content looks', async () => {
    const { codes } = await findings([{ name: 'Card', display: 'card', fields: [] }]);
    expect(codes).toEqual(['schema']);
  });

  it.each(['casino', 'app-demo', 'acme-content'])('%s passes without one', async (name) => {
    const repo = await readRepository(new NodeFileSystem(fileURLToPath(new URL(`../../../fixtures/${name}`, import.meta.url))));
    expect(validateRepository(repo)).toEqual([]);
  });
});
