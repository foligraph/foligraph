#!/usr/bin/env node
// "pnpm demo": builds what is missing, prepares a content repository from the
// fixture in .demo/<fixture> (its own git repository, branch main) and starts
// the Studio on it. The fixture is app-demo (a web application composed of
// layouts, pages, sections and nested widgets); --casino takes example 2,
// the content of an online casino (games, promotions, markets, safer
// gambling); --acme takes the small blog; --empty a project with nothing in
// it, to build a model from nothing. Options: --reset (start the
// content from scratch), --rebuild (build everything again), --no-open
// (don't open the browser).
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const args = new Set(process.argv.slice(2));
const fixture = args.has('--casino') ? 'casino' : args.has('--acme') ? 'acme-content' : args.has('--empty') ? 'empty' : 'app-demo';
const demo = join(root, '.demo', fixture);
const run = (cmd, argv, cwd = root) => execFileSync(cmd, argv, { cwd, stdio: 'inherit' });
const git = (...argv) => execFileSync('git', argv, { cwd: demo, stdio: 'pipe' });

// 1. Builds
const built = ['core', 'cli', 'studio-helper', 'mcp-server', 'sdk'].every((p) => existsSync(join(root, 'packages', p, 'dist')));
if (args.has('--rebuild') || !built) {
  console.log('Building the packages…');
  run('pnpm', ['build']);
}
if (args.has('--rebuild') || !existsSync(join(root, 'apps/studio/out/index.html'))) {
  console.log('Building the Studio…');
  run('pnpm', ['--filter', '@foligraph/studio', 'build']);
}

// 2. The content repository
if (args.has('--reset')) rmSync(demo, { recursive: true, force: true });
if (!existsSync(join(demo, '.git'))) {
  console.log(`Preparing the content repository in ${demo}`);
  if (fixture === 'empty') {
    // Git keeps no empty folders.
    for (const dir of ['content', 'model/types', 'model/relations', 'views', 'assets']) {
      mkdirSync(join(demo, dir), { recursive: true });
      writeFileSync(join(demo, dir, '.gitkeep'), '');
    }
    const config = { contentDir: 'content', typesDir: 'model/types', viewsDir: 'views', assets: { store: 'assets' } };
    writeFileSync(join(demo, 'foligraph.config.json'), `${JSON.stringify(config, null, 2)}\n`);
  } else cpSync(join(root, 'fixtures', fixture), demo, { recursive: true });
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Foligraph Demo');
  git('config', 'user.email', 'demo@example.invalid');
  git('add', '-A');
  git('commit', '-q', '-m', 'Initial content');
  // To try things out at once: no question what is being worked on.
  if (fixture === 'empty') git('checkout', '-q', '-b', 'change/practice');
}

// 3. The Studio
const child = spawn(process.execPath, [join(root, 'packages/cli/dist/bin.js'), 'studio', '--root', demo], {
  stdio: ['inherit', 'pipe', 'inherit'],
});
child.stdout.on('data', (chunk) => {
  const text = chunk.toString();
  process.stdout.write(text);
  const url = text.match(/https?:\/\/\S+#token=[0-9a-f]+/)?.[0];
  if (url && !args.has('--no-open')) {
    const opener = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open';
    spawn(opener, [url], { stdio: 'ignore', detached: true }).unref();
  }
});
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
child.on('exit', (code) => process.exit(code ?? 0));
