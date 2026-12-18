import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { HostingClient, type FetchLike } from '@foligraph/studio-helper';
import { afterEach, describe, expect, it } from 'vitest';
import { createServer, createTools, toolDefinitions } from '../src/index.js';

const FIXTURE = resolve(__dirname, '../../../fixtures/acme-content');

function copyFixture() {
  const dir = mkdtempSync(join(tmpdir(), 'foligraph-mcp-'));
  cpSync(FIXTURE, dir, { recursive: true });
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;

describe('MCP tools on a working copy', () => {
  let cleanup: (() => void) | undefined;
  afterEach(() => cleanup?.());

  it('creates content/home/news with index.md and meta.json (Agent creates entry via MCP)', async () => {
    const f = copyFixture();
    cleanup = f.cleanup;
    const tools = createTools({ root: f.dir, hosting: null });
    const r = (await tools.create_entry({ parent: 'home', name: 'news', type: 'Page', fields: { title: 'News' }, body: '# News' })) as Any;
    expect(r).toMatchObject({ path: 'home/news', files: ['content/home/news/meta.json', 'content/home/news/index.md'], ok: true, findings: [] });
    expect(JSON.parse(readFileSync(join(f.dir, 'content/home/news/meta.json'), 'utf8'))).toEqual({ type: 'Page', fields: { title: 'News' } });
    expect(readFileSync(join(f.dir, 'content/home/news/index.md'), 'utf8')).toBe('# News\n');

    const tree = (await tools.list_entries({ parent: 'home', depth: 1 })) as Any[];
    expect(tree.map((n) => n.path)).toContain('home/news');
    await expect(tools.create_entry({ parent: 'home', name: 'news', type: 'Page' })).rejects.toThrow(/already exists/);

    // A required field missing is reported for the entry that was written.
    const bad = (await tools.create_entry({ parent: 'home', name: 'empty', type: 'Page' })) as Any;
    expect(bad.ok).toBe(false);
    expect(bad.findings).toContainEqual(expect.objectContaining({ code: 'content.required', entry: 'home/empty', field: 'title' }));
  });

  it('makes an entry based on another, says what it has from there, and keeps the base while it is used', async () => {
    const f = copyFixture();
    cleanup = f.cleanup;
    const tools = createTools({ root: f.dir, hosting: null });
    await tools.create_entry({ parent: 'home', name: 'common', type: 'Page', fields: { title: 'Common', summary: 'For all' }, body: 'Hello', abstract: true, locked: { fields: ['summary'] } });
    const made = (await tools.create_entry({ parent: 'home', name: 'spring', type: 'Page', fields: { title: 'Spring' }, basedOn: 'home/common' })) as Any;
    expect(made.findings.filter((x: Any) => x.severity === 'error')).toEqual([]);
    expect(JSON.parse(readFileSync(join(f.dir, 'content/home/spring/meta.json'), 'utf8'))).toEqual({ type: 'Page', basedOn: 'home/common', fields: { title: 'Spring' } });
    const read = (await tools.read_entry({ path: 'home/spring' })) as Any;
    expect(read).toMatchObject({ fields: { title: 'Spring' }, effective: { fields: { title: 'Spring', summary: 'For all' } } });
    expect(((await tools.read_entry({ path: 'home/common' })) as Any).basedOnIt).toEqual(['home/spring']);

    // What the base locks is reported where it is changed.
    const broken = (await tools.update_entry({ path: 'home/spring', fields: { summary: 'Mine' } })) as Any;
    expect(broken.findings).toContainEqual(expect.objectContaining({ code: 'content.locked', entry: 'home/spring' }));
    await expect(tools.delete_entry({ path: 'home/common' })).rejects.toMatchObject({ code: 'in-use' });
    await tools.update_entry({ path: 'home/spring', basedOn: null });
    await tools.delete_entry({ path: 'home/common' });
    expect(existsSync(join(f.dir, 'content/home/common'))).toBe(false);
  });

  it('reads, changes and hides what an entry holds because its base does', async () => {
    const f = copyFixture();
    cleanup = f.cleanup;
    const tools = createTools({ root: f.dir, hosting: null });
    const file = (p: string) => join(f.dir, 'content', p, 'meta.json');
    const listed = async () => ((await tools.list_entries({ parent: 'home/second', depth: 1 })) as Any[]).map((n) => n.path);
    await tools.create_entry({ parent: 'home', name: 'first', type: 'Page', fields: { title: 'First' } });
    for (const name of ['one', 'two']) await tools.create_entry({ parent: 'home/first', name, type: 'Page', fields: { title: name, summary: 'Shared' } });
    await tools.create_entry({ parent: 'home', name: 'second', type: 'Page', fields: { title: 'Second' }, basedOn: 'home/first' });
    expect(await listed()).toEqual(['home/second/one', 'home/second/two']);

    // It can be read before it has a file; a change gives it one with that change alone.
    expect(await tools.read_entry({ path: 'home/second/one' })).toMatchObject({ echo: true, basedOn: 'home/first/one', fields: {}, effective: { fields: { title: 'one', summary: 'Shared' } } });
    expect(existsSync(file('home/second/one'))).toBe(false);
    expect(((await tools.update_entry({ path: 'home/second/one', fields: { summary: 'Other' } })) as Any).ok).toBe(true);
    expect(JSON.parse(readFileSync(file('home/second/one'), 'utf8'))).toEqual({ type: 'Page', basedOn: 'home/first/one', fields: { summary: 'Other' } });
    expect(((await tools.read_entry({ path: 'home/second/one' })) as Any).effective.fields).toEqual({ title: 'one', summary: 'Other' });

    expect(await tools.delete_entry({ path: 'home/second/two' })).toMatchObject({ hiddenIn: 'home/second' });
    expect(await listed()).toEqual(['home/second/one']);
    expect(JSON.parse(readFileSync(file('home/second'), 'utf8')).overrides).toEqual({ contains: { hide: ['home/first/two'] } });
    await tools.delete_entry({ path: 'home/second/one' });
    expect(await listed()).toEqual([]);
    expect(((await tools.validate({})) as Any).ok).toBe(true);
  });

  it('validate reports a broken link with entry and relation', async () => {
    const f = copyFixture();
    cleanup = f.cleanup;
    const tools = createTools({ root: f.dir, hosting: null });
    expect(((await tools.validate({})) as Any).ok).toBe(true);
    const upd = (await tools.update_entry({ path: 'home/blog/post-1', relations: { author: ['home/authors/nobody'] } })) as Any;
    expect(upd.ok).toBe(false);
    const v = (await tools.validate({})) as Any;
    expect(v.findings).toEqual([
      expect.objectContaining({ code: 'content.broken-link', severity: 'error', entry: 'home/blog/post-1', relation: 'author' }),
    ]);
    expect(((await tools.validate({ entry: 'home/blog/post-2' })) as Any).findings).toEqual([]);

    // Deleting a referenced entry reports the links it broke.
    await tools.update_entry({ path: 'home/blog/post-1', relations: { author: [{ to: 'home/authors/jane', props: { role: 'author' } }] } });
    const del = (await tools.delete_entry({ path: 'home/authors/jane' })) as Any;
    expect(del.deleted).toEqual(['home/authors/jane']);
    expect(del.findings.map((x: Any) => [x.code, x.entry, x.relation])).toContainEqual(['content.broken-link', 'home/blog/post-1', 'author']);
  });

  it('preview_view returns the denormalized tree', async () => {
    const f = copyFixture();
    cleanup = f.cleanup;
    const tools = createTools({ root: f.dir, hosting: null });
    const p = (await tools.preview_view({ name: 'home' })) as Any;
    expect(p.document).toMatchObject({ path: 'home', type: 'Page', fields: { title: 'Acme', summary: 'Welcome to Acme.' } });
    const blog = p.document.children.find((c: Any) => c.path === 'home/blog');
    const post = blog.children.find((c: Any) => c.path === 'home/blog/post-1');
    expect(post.relations.author).toMatchObject({ path: 'home/authors/jane', type: 'Author', fields: { name: 'Jane Doe' }, edge: { role: 'author' } });
    expect(p.entries).toContain('home/authors/jane');

    const list = (await tools.preview_view({ name: 'home', variant: 'list' })) as Any;
    expect(list.document.fields).toEqual({ title: 'Acme' });
    expect(list.document.children.every((c: Any) => !c.children)).toBe(true);

    const coll = (await tools.preview_view({ view: { name: 'authors', root: { type: 'Author' }, relations: [], depth: 0 } })) as Any;
    expect(coll.document.map((n: Any) => n.path)).toEqual(['home/authors/jane']);
  });

  it('writes the metamodel and views with their findings and plans migrations against HEAD', async () => {
    const f = copyFixture();
    cleanup = f.cleanup;
    git(f.dir, 'init', '-q', '-b', 'main');
    git(f.dir, 'add', '-A');
    git(f.dir, '-c', 'user.name=T', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', 'init');
    const tools = createTools({ root: f.dir, hosting: null });

    const article = (await tools.read_metamodel({ type: 'Article' })) as Any;
    const renamed = { ...article, fields: article.fields.map((x: Any) => (x.name === 'summary' ? { ...x, name: 'teaser' } : x)) };
    const w = (await tools.write_content_type({ type: renamed })) as Any;
    expect(w.file).toBe('model/types/Article.json');
    // The entries still hold "summary": findings for them, and a rename is proposed.
    expect(w.findings).toContainEqual(expect.objectContaining({ code: 'content.unknown-field', entry: 'home/blog/post-1', field: 'summary' }));
    expect(w.migrations[0]).toMatchObject({ change: { kind: 'field-removed', type: 'Article', field: 'summary' } });
    expect(w.migrations[0].options[0]).toEqual({ kind: 'rename', type: 'Article', from: 'summary', to: 'teaser' });

    const plan = (await tools.plan_migration({ against: 'main' })) as Any;
    expect(plan.proposals[0].affected).toEqual(['home/blog/post-1']);
    const applied = (await tools.apply_migration({ op: plan.proposals[0].options[0] })) as Any;
    expect(applied.changed).toEqual(['home/blog/post-1']);
    // The blog view still names "summary" in a variant: that is a view finding now.
    expect(applied.ok).toBe(true);
    expect(JSON.parse(readFileSync(join(f.dir, 'content/home/blog/post-1/meta.json'), 'utf8')).fields.teaser).toBe('Everything 20% off.');

    await expect(tools.write_content_type({ type: { name: '../evil', fields: [] } })).rejects.toMatchObject({ code: 'invalid-name' });

    const view = (await tools.write_view({ view: { name: 'authors', root: { type: 'Author' }, relations: ['nope'], depth: 0 } })) as Any;
    expect(view.file).toBe('views/authors.json');
    expect(view.ok).toBe(false);
    expect(view.findings[0]).toMatchObject({ view: 'authors' });
    expect(((await tools.list_views({})) as Any[]).map((v) => v.name)).toEqual(['authors', 'blog', 'home']);
  });

  it('reads the metamodel graph, writes and deletes relation types, and sets edges', async () => {
    const f = copyFixture();
    cleanup = f.cleanup;
    const tools = createTools({ root: f.dir, hosting: null });
    const mm = (await tools.read_metamodel({})) as Any;
    expect(mm.relations.map((r: Any) => r.name)).toEqual(['author', 'contains']);
    expect(((await tools.read_metamodel({ relation: 'author' })) as Any).inverse).toBe('articles');

    const w = (await tools.write_relation_type({ relation: { name: 'related', allow: [{ from: ['Article'], to: ['Article'] }], many: true, inverse: 'relatedFrom' } })) as Any;
    expect(w.file).toBe('model/relations/related.json');
    expect(w.ok).toBe(true);
    const set = (await tools.set_edges({ path: 'home/blog/post-1', relation: 'related', edges: ['home/blog/post-2'] })) as Any;
    expect(set).toMatchObject({ files: ['content/home/blog/post-1/meta.json'], ok: true });
    const entry = (await tools.read_entry({ path: 'home/blog/post-2' })) as Any;
    expect(entry.incoming).toContainEqual({ from: 'home/blog/post-1', relation: 'related' });
    const bad = (await tools.set_edges({ path: 'home/blog/post-1', relation: 'related', edges: ['home/authors/jane'] })) as Any;
    expect(bad.findings).toContainEqual(expect.objectContaining({ code: 'content.link-type', relation: 'related' }));

    const del = (await tools.delete_relation_type({ name: 'related' })) as Any;
    expect(del.findings).toContainEqual(expect.objectContaining({ code: 'content.unknown-relation', entry: 'home/blog/post-1' }));
    expect(del.migrations[0].options).toContainEqual({ kind: 'remove-relation', relation: 'related' });
    const applied = (await tools.apply_migration({ op: { kind: 'remove-relation', relation: 'related' } })) as Any;
    expect(applied).toMatchObject({ changed: ['home/blog/post-1'], ok: true });
    expect(((await tools.migrate_relations({ dryRun: true })) as Any).plan.relations).toEqual([]);
  });
});

describe('moving and ordering entries via MCP, as the Studio does', () => {
  let cleanup: (() => void) | undefined;
  afterEach(() => cleanup?.());

  it('renames "home/authors/jane" to "jane-doe", and the author edge of post-1 and a view that starts at her follow', async () => {
    const f = copyFixture();
    cleanup = f.cleanup;
    const tools = createTools({ root: f.dir, hosting: null });
    await tools.write_view({ view: { name: 'jane', root: { entry: 'home/authors/jane' }, relations: [], depth: 0 } });
    const r = (await tools.move_entry({ path: 'home/authors/jane', parent: 'home/authors', name: 'jane-doe' })) as Any;
    expect(r).toMatchObject({ path: 'home/authors/jane-doe', ok: true });
    expect(existsSync(join(f.dir, 'content/home/authors/jane'))).toBe(false);
    expect(existsSync(join(f.dir, 'content/home/authors/jane-doe/meta.json'))).toBe(true);
    const post = JSON.parse(readFileSync(join(f.dir, 'content/home/blog/post-1/meta.json'), 'utf8'));
    expect(post.relations.author).toEqual([{ to: 'home/authors/jane-doe', role: 'author' }]);
    expect(JSON.parse(readFileSync(join(f.dir, 'views/jane.json'), 'utf8')).root).toEqual({ entry: 'home/authors/jane-doe' });
  });

  it('moves "home/about/team" under "home/blog", and refuses a move into itself and a name that is taken', async () => {
    const f = copyFixture();
    cleanup = f.cleanup;
    const tools = createTools({ root: f.dir, hosting: null });
    const before = (await tools.read_entry({ path: 'home/about/team' })) as Any;
    const r = (await tools.move_entry({ path: 'home/about/team', parent: 'home/blog' })) as Any;
    if (r.ok === false) throw new Error(JSON.stringify(r.findings));
    expect(r.path).toBe('home/blog/team');
    expect(((await tools.read_entry({ path: 'home/blog/team' })) as Any).fields).toEqual(before.fields);
    await expect(tools.move_entry({ path: 'home/blog', parent: 'home/blog/post-1' })).rejects.toMatchObject({ code: 'invalid-move' });
    await expect(tools.move_entry({ path: 'home/blog/post-2', parent: 'home/blog', name: 'post-1' })).rejects.toMatchObject({ code: 'exists' });
    await expect(tools.move_entry({ path: 'home/nope', parent: 'home' })).rejects.toMatchObject({ code: 'not-found' });
  });

  it('puts the children of "home" in the order blog, about, authors', async () => {
    const f = copyFixture();
    cleanup = f.cleanup;
    const tools = createTools({ root: f.dir, hosting: null });
    const r = (await tools.set_child_order({ parent: 'home', children: ['home/blog', 'home/about', 'home/authors'] })) as Any;
    expect(r.files.length).toBeGreaterThan(0);
    const listed = ((await tools.list_entries({ parent: 'home', depth: 1 })) as Any[]).map((n) => n.path);
    expect(listed).toEqual(['home/blog', 'home/about', 'home/authors']);
    await expect(tools.set_child_order({ parent: 'home', children: ['home/blog'] })).rejects.toMatchObject({ code: 'invalid-order' });
  });
});

describe('MCP server over the protocol', () => {
  let cleanup: (() => void) | undefined;
  afterEach(() => cleanup?.());

  it('lists every tool and runs them, errors as tool errors', async () => {
    const f = copyFixture();
    cleanup = f.cleanup;
    const server = createServer({ root: f.dir, hosting: null });
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: 'test', version: '1.0.0' });
    await Promise.all([server.connect(a), client.connect(b)]);

    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(Object.keys(toolDefinitions).sort());
    for (const name of [
      'get_session', 'list_entries', 'read_entry', 'create_entry', 'update_entry', 'set_edges', 'delete_entry', 'read_metamodel',
      'write_content_type', 'delete_content_type', 'write_relation_type', 'delete_relation_type', 'migrate_relations', 'plan_migration', 'apply_migration', 'list_views', 'read_view',
      'write_view', 'preview_view', 'validate', 'list_changes', 'start_change', 'commit_changes', 'submit_change',
      'get_review_request', 'update_change', 'merge_change', 'discard_change', 'reopen_change', 'list_conflicts', 'resolve_conflicts',
      'move_entry', 'set_child_order', 'read_change_files',
    ]) {
      expect(tools.map((t) => t.name), name).toContain(name);
    }
    expect(tools.find((t) => t.name === 'create_entry')!.inputSchema.required).toEqual(['parent', 'name', 'type']);

    const r = (await client.callTool({ name: 'create_entry', arguments: { parent: 'home', name: 'news', type: 'Page', fields: { title: 'News' } } })) as Any;
    expect(r.isError).toBeFalsy();
    expect(JSON.parse(r.content[0].text)).toMatchObject({ path: 'home/news', ok: true });
    expect(existsSync(join(f.dir, 'content/home/news/index.md'))).toBe(true);

    const e = (await client.callTool({ name: 'read_entry', arguments: { path: 'home/nope' } })) as Any;
    expect(e.isError).toBe(true);
    expect(JSON.parse(e.content[0].text)).toMatchObject({ code: 'not-found' });
    await client.close();
  });
});

describe('Agent submits change via MCP', () => {
  let cleanup: (() => void) | undefined;
  afterEach(() => cleanup?.());

  it('starts "agent-edit", edits home, commits, pushes and opens a review request to main', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'foligraph-mcp-git-'));
    cleanup = () => rmSync(dir, { recursive: true, force: true });
    const origin = join(dir, 'origin.git');
    const work = join(dir, 'work');
    execFileSync('git', ['init', '-q', '--bare', origin]);
    execFileSync('git', ['clone', '-q', origin, work], { stdio: 'ignore' });
    for (const [k, v] of [['user.name', 'Agent'], ['user.email', 'agent@example.com'], ['commit.gpgsign', 'false'], ['core.hooksPath', '/dev/null']]) git(work, 'config', k!, v!);
    git(work, 'checkout', '-q', '-b', 'main');
    cpSync(FIXTURE, work, { recursive: true });
    git(work, 'add', '-A');
    git(work, 'commit', '-q', '-m', 'init');
    git(work, 'push', '-q', '-u', 'origin', 'main');

    const opened: unknown[] = [];
    const fetch: FetchLike = async (url, init) => {
      const path = new URL(url).pathname;
      if (init?.method === 'POST' && path.endsWith('/pulls')) {
        opened.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ number: 1 }), { status: 201 });
      }
      if (path.endsWith('/pulls')) return new Response('[]');
      if (path.endsWith('/pulls/1')) {
        return new Response(JSON.stringify({ number: 1, html_url: 'https://github.com/acme/c/pull/1', title: 'Agent edit', state: 'open', head: { ref: 'change/agent-edit', sha: 's' } }));
      }
      if (path.endsWith('check-runs')) return new Response('{"check_runs":[]}');
      if (path.endsWith('/status')) return new Response('{"statuses":[]}');
      return new Response('[]');
    };
    const hosting = new HostingClient({ kind: 'github', owner: 'acme', repo: 'c', host: 'github.com' }, { fetch, token: 'gho_x' });
    const tools = createTools({ root: work, hosting, credentialsCheck: async () => false });

    expect(await tools.start_change({ name: 'agent-edit' })).toMatchObject({ branch: 'change/agent-edit', state: 'draft' });
    expect(((await tools.update_entry({ path: 'home', fields: { title: 'Acme by agent' } })) as Any).ok).toBe(true);
    const c = (await tools.commit_changes({ message: 'Agent edit of home' })) as Any;
    expect(c).toMatchObject({ pushed: true, ok: true });
    const rr = (await tools.submit_change({ name: 'agent-edit', title: 'Agent edit' })) as Any;
    expect(rr).toMatchObject({ number: 1, state: 'open', url: 'https://github.com/acme/c/pull/1' });
    expect(opened).toEqual([{ title: 'Agent edit', head: 'change/agent-edit', base: 'main', body: '' }]);
    expect(git(origin, 'log', '-1', '--format=%s', 'change/agent-edit').trim()).toBe('Agent edit of home');
    expect(git(origin, 'log', '-1', '--format=%s', 'main').trim()).toBe('init');
    expect(((await tools.get_session({})) as Any).branch).toBe('change/agent-edit');
    const head = (await tools.read_change_files({ name: 'agent-edit', at: 'head' })) as Any;
    const base = (await tools.read_change_files({ name: 'agent-edit', at: 'base' })) as Any;
    expect(JSON.parse(head.files['content/home/meta.json']).fields.title).toBe('Acme by agent');
    expect(JSON.parse(base.files['content/home/meta.json']).fields.title).toBe('Acme');
  });
});
