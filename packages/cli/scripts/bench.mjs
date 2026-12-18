// Fitness functions "Publish within 1 minute" and "Incremental build scope":
// a 10,000-entry repository, a full publish, then a one-entry change published incrementally.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { publish } from '../dist/commands/publish.js';
import { FolderStore } from '../dist/store.js';

const N_SECTIONS = 100, N_PER_SECTION = 99, N_AUTHORS = 99; // 1 + 100 + 9,900 + 1 + 99 ≈ 10,100 entries
const dir = mkdtempSync(join(tmpdir(), 'foligraph-bench-'));
const repo = join(dir, 'repo');
const sh = (...args) => execFileSync('git', args, { cwd: repo, stdio: 'pipe' });
const entry = (path, type, fields, body = '') => {
  mkdirSync(join(repo, 'content', path), { recursive: true });
  writeFileSync(join(repo, 'content', path, 'meta.json'), JSON.stringify({ type, fields }, null, 2) + '\n');
  writeFileSync(join(repo, 'content', path, 'index.md'), body + '\n');
};
try {
  cpSync(new URL('../../../fixtures/acme-content/model', import.meta.url), join(repo, 'model'), { recursive: true });
  mkdirSync(join(repo, 'views'), { recursive: true });
  writeFileSync(join(repo, 'foligraph.config.json'), '{}\n');
  writeFileSync(join(repo, 'views/home.json'), JSON.stringify({ name: 'home', root: { entry: 'home' }, relations: ['children'], depth: 1, fields: ['title'], fragments: [{ by: 'subtree' }] }));
  writeFileSync(join(repo, 'views/blog.json'), JSON.stringify({ name: 'blog', root: { type: 'Article' }, relations: ['author'], depth: 0, fields: ['title', 'date'], variants: { list: { fields: ['title'], relations: [] } } }));
  for (let s = 0; s < 5; s++) {
    writeFileSync(join(repo, `views/section-${s}.json`), JSON.stringify({ name: `section-${s}`, root: { entry: `home/section-${s}` }, relations: ['children', 'author'], depth: 1, variants: { list: { fields: ['title'] } }, fragments: [{ by: 'depth' }] }));
  }
  entry('home', 'Page', { title: 'Home' });
  entry('home/authors', 'Page', { title: 'Authors' });
  for (let a = 0; a < N_AUTHORS; a++) entry(`home/authors/a-${a}`, 'Author', { name: `Author ${a}` });
  for (let s = 0; s < N_SECTIONS; s++) {
    entry(`home/section-${s}`, 'Page', { title: `Section ${s}` });
    for (let i = 0; i < N_PER_SECTION; i++) {
      entry(`home/section-${s}/post-${i}`, 'Article', { title: `Post ${s}.${i}`, date: '2026-01-01', author: `home/authors/a-${(s * 7 + i) % N_AUTHORS}` }, `Body of post ${s}.${i}.`);
    }
  }
  execFileSync('git', ['init', '-q', '-b', 'main', repo]);
  sh('config', 'user.email', 'bench@example.com'); sh('config', 'user.name', 'Bench');
  sh('add', '-A'); sh('commit', '-q', '-m', 'content');
  const store = new FolderStore(join(dir, 'views'));

  const full = await publish({ root: repo, store });
  console.log(`full publish:        ${(full.durationMs / 1000).toFixed(1)} s, ${full.uploaded} objects, views ${full.rebuilt.length}`);

  writeFileSync(join(repo, 'content/home/section-42/post-7/meta.json'), JSON.stringify({ type: 'Article', fields: { title: 'Typo fixed', date: '2026-01-01', author: 'home/authors/a-1' } }, null, 2) + '\n');
  sh('commit', '-q', '-am', 'typo fix');
  const inc = await publish({ root: repo, store });
  console.log(`incremental publish: ${(inc.durationMs / 1000).toFixed(1)} s, ${inc.uploaded} objects, rebuilt [${inc.rebuilt.join(', ')}], reused [${inc.reused.join(', ')}]`);
  const ok = inc.durationMs <= 60_000 && !inc.rebuilt.includes('home') && !inc.rebuilt.some((v) => v.startsWith('section-'));
  console.log(`publish.duration{entries=10000} <= 60 s: ${inc.durationMs <= 60_000 ? 'PASS' : 'FAIL'}; incremental scope: ${ok ? 'PASS' : 'FAIL'}`);
  process.exitCode = ok ? 0 : 1;
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
