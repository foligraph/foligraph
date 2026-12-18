import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
// The types are generated as "foligraph types" does it, from the blog example (core and cli are devDependencies).
import { readRepository } from '@foligraph/core';
import { NodeFileSystem } from '@foligraph/core/node';
import { generateTypes } from '@foligraph/cli';

const FIXTURE = fileURLToPath(new URL('../../../fixtures/acme-content', import.meta.url));
const SDK = fileURLToPath(new URL('../src/index', import.meta.url));

/** What the compiler says of an app that reads the views with the generated types. */
async function compile(app: string): Promise<string[]> {
  const repo = await readRepository(new NodeFileSystem(FIXTURE));
  const dir = mkdtempSync(join(tmpdir(), 'foligraph-sdk-types-'));
  writeFileSync(join(dir, 'foligraph-types.ts'), generateTypes(repo.metamodel, repo.views));
  writeFileSync(join(dir, 'app.ts'), `import { createClient } from ${JSON.stringify(SDK)};\nimport type { Views } from './foligraph-types';\n${app}`);
  const program = ts.createProgram([join(dir, 'app.ts')], {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ['lib.es2022.d.ts', 'lib.dom.d.ts'],
    skipLibCheck: true,
  });
  return ts.getPreEmitDiagnostics(program).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
}

describe('SDK types', () => {
  it('takes the Views that "foligraph types" writes: names and variants are checked, and a read gives the document of its view', async () => {
    const said = await compile(`
const client = createClient<Views>({ baseUrl: 'https://views.example.com' });
export async function read() {
  const posts = await client.view('blog', 'summary');
  const types: 'Article'[] = posts.map((p) => p.type);
  const title: string | undefined = posts[0]?.fields.title;
  const home = await client.select('home', { depth: 1 });
  const path: string = home.path;
  // @ts-expect-error a view that is not there
  await client.view('blgo');
  // @ts-expect-error a variant the view does not have
  await client.view('blog', 'tiny');
  // @ts-expect-error an article has no field of this name
  posts[0]?.fields.nope;
  return { types, title, path };
}
`);
    expect(said).toEqual([]);
  });

  it('reads any view by any name without generated types', async () => {
    const said = await compile(`
const client = createClient({ baseUrl: 'https://views.example.com' });
export async function read() {
  const doc = await client.view('anything', 'any-variant');
  return Array.isArray(doc) ? doc.length : doc.fields;
}
`);
    expect(said).toEqual([]);
  });
});
