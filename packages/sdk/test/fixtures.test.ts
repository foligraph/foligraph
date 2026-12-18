/**
 * The contract between the publisher and its readers, checked from the reader's side: the SDK reads
 * every view, variant and fragment of a Publication the core makes of each example repository, and
 * gets what was published. A change to the publisher that the released SDK would misread fails here.
 */
import { describe, expect, it } from 'vitest';
import { fileURLToPath } from 'node:url';
import { planPublication, readRepository, POINTER_FILE } from '@foligraph/core';
import { NodeFileSystem } from '@foligraph/core/node';
import { createClient, type ViewNode } from '../src/index.js';

const FIXTURES = ['acme-content', 'casino', 'app-demo'];

const paths = (doc: ViewNode | ViewNode[]): string[] => {
  const out: string[] = [];
  const walk = (n: ViewNode) => {
    out.push(n.path);
    n.children?.forEach(walk);
  };
  (Array.isArray(doc) ? doc : [doc]).forEach(walk);
  return out.sort();
};

describe.each(FIXTURES)('the SDK reading a Publication of %s', (fixture) => {
  it('reads every view and variant as published, and every fragment through a selective read', async () => {
    const repo = await readRepository(new NodeFileSystem(fileURLToPath(new URL(`../../../fixtures/${fixture}`, import.meta.url))));
    const plan = await planPublication(repo, { branch: 'main', commit: 'c0ffee' });
    const files = new Map([[`main/${POINTER_FILE}`, JSON.stringify(plan.pointer)], ...[...plan.objects].map(([k, v]) => [`main/${k}`, v] as [string, string])]);
    const methods = new Set<string>();
    const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      methods.add(init?.method ?? 'GET');
      const body = files.get(String(input).replace('https://views.test/', ''));
      return body === undefined ? new Response('not found', { status: 404 }) : new Response(body, { status: 200 });
    }) as typeof globalThis.fetch;
    const client = createClient({ baseUrl: 'https://views.test', fetch });

    expect(await client.publication()).toMatchObject({ commit: 'c0ffee', branch: 'main' });
    const views = Object.entries(plan.pointer.views);
    expect(views.length).toBe(Object.keys(repo.views).length);
    let fragments = 0;
    for (const [name, entry] of views) {
      for (const [variant, key] of Object.entries(entry.variants)) {
        expect(await client.view(name, variant), `${name}/${variant}`).toEqual(JSON.parse(plan.objects.get(key)!));
      }
      const full = JSON.parse(plan.objects.get(entry.variants.full!)!) as ViewNode | ViewNode[];
      const manifest = await client.manifest(name);
      expect(manifest).toEqual(JSON.parse(plan.objects.get(entry.manifest)!));
      for (const f of manifest.fragments) {
        fragments++;
        if (f.kind === 'subtree') {
          const doc = await client.select(name, { subtrees: [f.at as string] });
          const part = Array.isArray(doc) ? doc[0] : doc.children![0];
          expect(part, `${name} subtree ${f.at}`).toEqual(JSON.parse(plan.objects.get(f.object)!));
        } else if (f.kind === 'depth') {
          const doc = await client.select(name, { depth: f.at as number });
          expect(paths(doc).length, `${name} depth ${f.at}`).toBeGreaterThan(0);
          expect(paths(full)).toEqual(expect.arrayContaining(paths(doc)));
        } else if (f.kind === 'fields') {
          const doc = await client.select(name, { groups: [f.at as string] });
          expect(paths(doc), `${name} fields ${f.at}`).toEqual(paths(full));
        }
      }
    }
    expect(fragments).toBeGreaterThan(0);
    expect([...methods]).toEqual(['GET']);
  });
});
